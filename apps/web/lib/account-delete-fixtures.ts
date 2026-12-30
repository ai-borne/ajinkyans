import type { CloudflareEnv } from "./env.ts";
import type { AccountDeletionWorld } from "./account-delete.ts";
import type { MemberClient } from "./account-member.ts";
import { deletePhotoObjects } from "./r2.ts";

// Test support for lib/account-delete-route.test.ts: a member's own database session, a storage bucket and the server's
// sign-in service, all made up, joined to the real deletion steps and the real storage code. Every step that changes
// something is written to one log in the order it happened, so a test can say what came before what.

export const memberId = "00000000-0000-4000-8000-00000000a001";
export const schoolNumber = "1204";

export function photoIds(count: number, prefix = "b"): string[] {
  return Array.from({ length: count }, (_, index) => `00000000-0000-4000-8${prefix}00-${index.toString(16).padStart(12, "0")}`);
}

export type Scenario = {
  signedIn?: boolean;
  // Connected to Apple, and whether that was switched off just now.
  apple?: "on" | "off";
  human?: boolean;
  serviceRole?: boolean;
  profileNumber?: string | null;
  ids?: string[];
  preview?: unknown;
  previewFails?: boolean;
  profileFails?: boolean;
  listFails?: boolean;
  markFails?: boolean;
  storageFails?: boolean;
  userError?: unknown;
  // For later rounds: how many calls of each kind succeed before the rest fail.
  storageFailsAfter?: number;
  previewFailsAfter?: number;
};

export const secret = "server-only-test-secret";
export const startedAt = 1_800_000_000_000;

export function setup(scenario: Scenario = {}) {
  const log: string[] = [];
  const reads: string[] = [];
  const ids = [...(scenario.ids ?? photoIds(2))];
  const clock = { now: startedAt };
  let previews = 0;
  let stores = 0;
  const preview = scenario.preview ?? [{ photographs: ids.length, likes: 4, links: 1, last_admin: false }];

  function from(table: string) {
    const filters: string[] = [];
    const builder = {
      select(columns: string) {
        reads.push(`${table}: ${columns}`);
        return builder;
      },
      eq(column: string, value: string) {
        filters.push(`${column}=${value}`);
        reads.push(`${table} where ${column}=${value}`);
        return builder;
      },
      order() {
        return builder;
      },
      async maybeSingle() {
        if (scenario.profileFails) return { data: null, error: { message: "down" } };
        const number = scenario.profileNumber === undefined ? schoolNumber : scenario.profileNumber;
        const mine = filters.includes(`id=${memberId}`);
        return { data: mine && number != null ? { school_number: number } : null, error: null };
      },
    };
    return builder;
  }

  // own_photo_ids() lists the signed-in member's own ids, removed and held ones too, a page at a time, in id order.
  const ownIds = {
    order(column: string) {
      reads.push(`rpc own_photo_ids order ${column}`);
      return ownIds;
    },
    async range(start: number, end: number) {
      reads.push(`rpc own_photo_ids rows ${start}-${end}`);
      if (scenario.listFails) return { data: null, error: { message: "down" } };
      return { data: [...ids].sort().slice(start, end + 1).map((id) => ({ id })), error: null };
    },
  };

  function rpc(name: string) {
    reads.push(`rpc ${name}`);
    if (name === "own_photo_ids") return ownIds;
    if (name === "start_leaving") {
      log.push("leaving");
      return Promise.resolve({ data: null, error: scenario.markFails ? { message: "down" } : null });
    }
    previews += 1;
    const fails = scenario.previewFails || (scenario.previewFailsAfter !== undefined && previews > scenario.previewFailsAfter);
    if (name !== "account_deletion_preview" || fails) return Promise.resolve({ data: null, error: { message: "down" } });
    return Promise.resolve({ data: preview, error: null });
  }

  const removed: string[] = [];
  const bucket = {
    delete: async (keys: string[]) => {
      stores += 1;
      if (scenario.storageFails || (scenario.storageFailsAfter !== undefined && stores > scenario.storageFailsAfter)) {
        throw new Error("storage down");
      }
      removed.push(...keys);
      log.push(`files ${keys.length}`);
    },
  };
  const env = { PHOTOS_BUCKET: bucket } as unknown as CloudflareEnv;

  const world: AccountDeletionWorld = {
    session: async () =>
      scenario.signedIn === false
        ? { error: Response.json({ error: "sign in" }, { status: 401 }) }
        : { client: { from, rpc } as unknown as MemberClient, userId: memberId, appleSubject: scenario.apple ? "001.apple" : null },
    appleOff: async (id) => id === memberId && scenario.apple === "off",
    human: async (token) => {
      log.push(`human ${String(token)}`);
      return scenario.human ?? true;
    },
    removeFiles: (keys) => deletePhotoObjects(env, keys),
    deleteUser:
      scenario.serviceRole === false
        ? null
        : async (id) => {
            log.push(`delete user ${id}`);
            return { error: scenario.userError ?? null };
          },
    endSession: async () => {
      log.push("end session");
    },
    secret,
    now: () => clock.now,
  };
  return { world, log, reads, removed, ids, clock };
}

export function ask(body: unknown): Request {
  return new Request("http://localhost/api/v1/account/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export const confirmed = { schoolNumber, turnstileToken: "human-token" };
