import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { SESSION_ENDED_CODE } from "@ajinkyans/core";
import { FAKE_KEYS, assertNoSecrets, localAddress } from "../lib/e2e-env.ts";
import { fakeAuth, type FakeAuth } from "./fake-auth.ts";
import { answer, type FakeAnswer, type FakeRequest } from "./fake-http.ts";
import { lookups, type Lookups } from "./fake-lookups.ts";
import { fakeRest } from "./fake-rest.ts";
import { together, type Together } from "./fake-together.ts";
import { unlucky, type Unlucky } from "./fake-unlucky.ts";

// A stand-in for Supabase, used only by tests: made-up members and photographs, a sign-in of its own, and nothing kept.
// It answers on this computer alone, and refuses to start if it is given a real address or finds one of the app's secrets.

export type FakeBackend = { address: string; close: () => Promise<void> };

const KEYS: readonly unknown[] = Object.values(FAKE_KEYS);
// The browser is on the site's address, not this one, so it asks first whether it may call.
const CROSS_ORIGIN = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PATCH, DELETE",
  "access-control-allow-headers": "*, authorization",
};

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const text = Buffer.concat(parts).toString("utf8");
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function respond(auth: FakeAuth, noted: Lookups, request: FakeRequest, key: unknown): FakeAnswer {
  if (!KEYS.includes(key)) return answer(401, { message: "Not one of the made-up keys" });
  const toDatabase = !request.path.startsWith("/auth/");
  // As the real one does before every request (supabase/migrations/20270102120000_open_sessions_only.sql).
  if (toDatabase && auth.ended(request.token)) return answer(401, { code: SESSION_ENDED_CODE, message: "Signed out" });
  const known = noted(request) ?? auth.handle(request) ?? (toDatabase ? fakeRest(request, auth.memberOf(request.token)) : null);
  if (known) return known;
  const call = `${request.method} ${request.path}`;
  console.error(`The fake backend does not know ${call}`);
  return answer(501, { message: `The fake backend does not know ${call}` });
}

async function serve(auth: FakeAuth, noted: Lookups, asTogether: Together, mustFail: Unlucky, incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
  let reply = answer(200, null);
  if (incoming.method !== "OPTIONS") {
    const url = new URL(incoming.url ?? "/", "http://fake");
    const token = /^bearer (.+)$/i.exec(incoming.headers.authorization ?? "")?.[1] ?? null;
    const request = { method: incoming.method ?? "", path: url.pathname, query: url.searchParams, body: await readBody(incoming), token };
    const memberId = auth.memberOf(token);
    if (mustFail(request, memberId)) reply = answer(503, { message: "Made-up failure" });
    else if (!(await asTogether(request, memberId))) reply = answer(503, { message: "Asked for on its own" });
    else reply = respond(auth, noted, request, incoming.headers.apikey);
  }
  if (reply.quiet === "silent") return;
  if (reply.quiet === "cut") return void outgoing.destroy();
  outgoing.writeHead(reply.status, { ...CROSS_ORIGIN, "content-type": "application/json" });
  outgoing.end(reply.body === null ? undefined : JSON.stringify(reply.body));
}

export async function startFakeBackend(options: {
  address: string;
  env: Record<string, string | undefined>;
  // Every secret the app knows (lib/e2e-env.ts reads them from .dev.vars.example).
  names: string[];
}): Promise<FakeBackend> {
  const { hostname, port } = localAddress(options.address);
  assertNoSecrets(options.env, options.names);
  const auth = fakeAuth();
  const noted = lookups();
  const asTogether = together();
  const mustFail = unlucky();
  const server = createServer((incoming, outgoing) => {
    serve(auth, noted, asTogether, mustFail, incoming, outgoing).catch(() => outgoing.writeHead(500, CROSS_ORIGIN).end());
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(Number(port), hostname, resolve));
  return {
    address: `http://${hostname}:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
