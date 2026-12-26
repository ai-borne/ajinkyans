import { BOT_CHECK_TOKEN_MAX } from "@ajinkyans/core";
import type { DiagnosticArea } from "@ajinkyans/core/diagnostics";
import { BOT_CHECK } from "./bot-check.ts";
import { reportServerError } from "./diagnostics-server.ts";

const COOKIE = "aj_turnstile_login";
// What a member cannot do while Cloudflare does not answer. Anything else is filed under the server.
const HELD_UP: Readonly<Record<string, DiagnosticArea>> = { login: "signIn", upload: "upload" };

export function turnstileCookieName() {
  return COOKIE;
}

async function hmac(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function signLoginClearance(secret: string): Promise<string> {
  const payload = String(Date.now() + 10 * 60 * 1000);
  return `${payload}.${await hmac(payload, secret)}`;
}

export async function loginClearanceValid(value: string | undefined, secret: string): Promise<boolean> {
  if (!value || !secret) return false;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  const expected = await hmac(payload, secret);
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) {
    diff |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  }
  if (diff !== 0) return false;
  return Number(payload) > Date.now();
}

export async function verifyTurnstile(options: {
  token: unknown;
  action: string;
  secret: string;
  hostnames: string;
  remoteIp: string | null;
}): Promise<boolean> {
  const expected = new Set(
    options.hostnames
      .split(",")
      .map((hostname) => hostname.trim())
      .filter(Boolean),
  );
  if (
    typeof options.token !== "string" ||
    options.token.length === 0 ||
    options.token.length > BOT_CHECK_TOKEN_MAX ||
    expected.size === 0 ||
    !options.secret
  ) {
    return false;
  }

  const noAnswer = { area: HELD_UP[options.action] ?? "server", step: "botCheck" } as const;
  try {
    const body = new URLSearchParams({
      secret: options.secret,
      response: options.token,
    });
    if (options.remoteIp) body.set("remoteip", options.remoteIp);
    const response = await fetch(`${BOT_CHECK}/turnstile/v0/siteverify`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      reportServerError({ ...noAnswer, status: response.status });
      return false;
    }
    const result = (await response.json()) as { success?: boolean; action?: string; hostname?: string };
    return Boolean(result.success && result.action === options.action && result.hostname && expected.has(result.hostname));
  } catch (error) {
    reportServerError({ ...noAnswer, error });
    return false;
  }
}
