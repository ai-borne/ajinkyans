import { CAPTURE_DAY_FIELD, MAX_TAGS_PER_PHOTO, PHOTO_IMAGE_VARIANTS, type Database, type PhotoCopies } from "@ajinkyans/core";
import { createClient } from "@supabase/supabase-js";
import { tagEmailSender } from "../content/tag-email.ts";
import type { CloudflareEnv } from "./env.ts";
import { quarterFile } from "./image-fixtures.ts";
import { clefScorer, type ClefAi } from "./moderate-photo.ts";
import { deletePhotoObjects, putPhotoObject } from "./r2.ts";
import { verifySessionIdentity } from "./session-claims.ts";
import { deliverTagEmails } from "./tags.ts";
import type { UploadWorld } from "./upload-photo.ts";

// Test support for lib/upload-photo.test.ts: the real upload steps, database client, storage code, photo check
// and tag emails, over a made-up internet and a made-up bucket. Every call that would leave the Worker is written to one
// log, in order, so a test can say what came before what, and count them against the Workers Free plan's limit.

export const memberId = "00000000-0000-4000-8000-00000000a001";
export const uploadKey = "11111111-1111-4111-8111-111111111111";
export const postKey = "22222222-2222-4222-8222-222222222222";
export const postId = "00000000-0000-4000-8000-00000000c001";
export const savedId = "00000000-0000-4000-8000-00000000b001";

const settings = {
  SUPABASE_URL: "https://database.test",
  SUPABASE_ANON_KEY: "anon-test-key",
  RESEND_API_KEY: "email-test-key",
  RESEND_FROM: "archive@example.test",
};

export type Scenario = {
  signedIn?: boolean;
  status?: string;
  burst?: number;
  // The database already holds a photograph with this upload key.
  saved?: boolean;
  // Another request with the same key saves first, after this one has looked.
  raced?: boolean;
  insertFails?: boolean;
  // What the database says when the photograph is saved, or asked for its post, in place of doing it.
  insertRefuses?: string;
  joinRefuses?: string;
  claimRefuses?: string;
  // The member has removed the post since its first photograph arrived.
  postGone?: boolean;
  // Which stored file cannot be written: "master.jpg", for example.
  storageFails?: string;
  // Every file's first write fails and its second works.
  storageStumbles?: boolean;
  // The score for nudity the photo check gives each picture, in the order it is asked.
  nudity?: (number | null)[];
  tagged?: number;
  // The database cannot save the school numbers.
  tagsFail?: boolean;
  // The school numbers the saved photograph already has.
  tagsThere?: string[];
};

export type Stored = Map<string, Uint8Array>;

export function setup(scenario: Scenario = {}) {
  const log: string[] = [];
  const stored: Stored = new Map();
  const inserted: Record<string, unknown>[] = [];
  const joined: Record<string, unknown>[] = [];
  const claimed: Record<string, unknown>[] = [];
  const checked: string[] = [];
  const marks: string[] = [];
  let lookups = 0;

  const rows = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
  const candidates = Array.from({ length: scenario.tagged ?? 0 }, (_, index) => ({
    notification_id: `note-${index}`,
    to_email: `member${index}@example.test`,
    school_number: String(4000 + index),
    photo_id: "photo",
  }));

  async function database(method: string, path: string, body: string): Promise<Response> {
    if (path === "/auth/v1/user") return scenario.signedIn === false ? rows({ message: "no session" }, 401) : rows({ id: memberId, email: null });
    if (path === "/rest/v1/profiles") return rows([{ username: "Meera", status: scenario.status ?? "vouched" }]);
    if (path === "/rest/v1/rpc/vouching_enabled") return rows(true);
    if (path === "/rest/v1/rpc/upload_burst_count") return rows(scenario.burst ?? 0);
    if (path === "/rest/v1/rpc/claim_upload") {
      if (scenario.claimRefuses) return rows({ code: scenario.claimRefuses, message: "internal detail that must not leak" }, 400);
      claimed.push(JSON.parse(body) as Record<string, unknown>);
      return new Response(null, { status: 204 });
    }
    if (path === "/rest/v1/rpc/join_post") {
      if (scenario.joinRefuses) return rows({ code: scenario.joinRefuses, message: "internal detail that must not leak" }, 400);
      joined.push(JSON.parse(body) as Record<string, unknown>);
      return rows(scenario.postGone ? null : postId);
    }
    if (path === "/rest/v1/rpc/tag_email_candidates") return rows(candidates);
    if (path === "/rest/v1/rpc/tag_emails_sent_today") return rows(0);
    if (path === "/rest/v1/photos" && method === "GET") {
      lookups += 1;
      const found = scenario.saved || (scenario.raced && lookups > 1);
      return rows(found ? [{ id: savedId, moderation_status: "clear" }] : []);
    }
    if (path === "/rest/v1/photos" && method === "POST") {
      if (scenario.raced) return rows({ code: "23505", message: "duplicate key" }, 409);
      if (scenario.insertRefuses) return rows({ code: scenario.insertRefuses, message: "internal detail that must not leak" }, 400);
      if (scenario.insertFails) return rows({ code: "XX000", message: "internal detail that must not leak" }, 500);
      inserted.push(JSON.parse(body) as Record<string, unknown>);
    }
    if (path === "/rest/v1/photo_tags" && method === "GET") return rows((scenario.tagsThere ?? []).map((school_number) => ({ school_number })));
    if (path === "/rest/v1/photo_tags" && scenario.tagsFail) return rows({ code: "XX000", message: "internal detail that must not leak" }, 500);
    return new Response(null, { status: 204 });
  }

  const internet = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    log.push(`${request.method} ${url.host}${url.pathname}`);
    if (url.origin === settings.SUPABASE_URL) return database(request.method, url.pathname, await request.text());
    if (url.href.startsWith(tagEmailSender.endpoint)) return rows({ data: [] });
    throw new Error(`nobody else is asked: ${url.host}`);
  };

  const tried = new Set<string>();
  const bucket = {
    put: async (key: string, bytes: Uint8Array) => {
      log.push(`R2 put ${key}`);
      const first = !tried.has(key);
      tried.add(key);
      if ((scenario.storageStumbles && first) || (scenario.storageFails && key.endsWith(scenario.storageFails))) throw new Error("storage down");
      stored.set(key, bytes);
    },
    delete: async (keys: string[]) => {
      log.push("R2 delete");
      for (const key of keys) stored.delete(key);
    },
  };
  const env = { ...settings, PHOTOS_BUCKET: bucket } as unknown as CloudflareEnv;

  const ai: ClefAi = {
    run: async (_model, input) => {
      log.push("AI");
      const score = scenario.nudity?.[checked.length] ?? 0;
      checked.push((input.images as { base64: string }[])[0]!.base64);
      if (scenario.nudity && scenario.nudity[checked.length - 1] === null) throw new Error("model down");
      const answer = (noul: number) => ({ type: "noul", noul });
      return { answers: { sexual: answer(0), nudity: answer(score), violence: answer(0) } };
    },
  };

  const client = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { fetch: internet, headers: { Authorization: "Bearer member" } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const world: UploadWorld = {
    session: async () => {
      const identity = await verifySessionIdentity(client.auth, "member");
      return identity ? { client, userId: identity.userId } : { error: Response.json({ error: "sign in" }, { status: 401 }) };
    },
    store: { put: (key, bytes) => putPhotoObject(env, key, bytes), remove: (keys) => deletePhotoObjects(env, keys) },
    sendTagEmails: (photoId, tagger) => deliverTagEmails(client, env, { photoId, tagger, site: "https://example.test" }),
    scorer: clefScorer(ai, () => undefined),
    mark: async (id, status) => {
      await client.from("photos").update({ moderation_status: status }).eq("id", id);
      marks.push(status);
    },
  };
  return { world, internet, log, stored, inserted, joined, claimed, checked, marks };
}

const picture = quarterFile(64, 48, "jpeg");

// A small photograph is sent at its own size three times, so one file serves for all three copies.
export const goodCopies: PhotoCopies<Uint8Array> = { master: picture, display: picture, thumb: picture };

export function uploadRequest(
  options: { copies?: Partial<PhotoCopies<Uint8Array | null>>; type?: string; fields?: Record<string, string | null>; headers?: Record<string, string> } = {},
): Request {
  const form = new FormData();
  const copies = { ...goodCopies, ...options.copies };
  for (const name of PHOTO_IMAGE_VARIANTS) {
    const bytes = copies[name];
    if (bytes) form.set(name, new Blob([new Uint8Array(bytes)], { type: options.type ?? "image/jpeg" }), "a.jpg");
  }
  const fields = { uploadKey, postKey, position: "0", batchYear: "2002", house: "karve", occasion: "reunion", occasionNote: "", schoolNumbers: "", [CAPTURE_DAY_FIELD]: "1998-06-21", ...options.fields };
  for (const [name, value] of Object.entries(fields)) if (value !== null) form.set(name, value);
  return new Request("http://localhost/api/v1/uploads", { method: "POST", body: form, headers: options.headers });
}

export const fullTags = Array.from({ length: MAX_TAGS_PER_PHOTO }, (_, index) => String(4000 + index)).join(", ");
