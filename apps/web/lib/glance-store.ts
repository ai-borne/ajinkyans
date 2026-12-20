import {
  SHARE_HASH_PATTERN,
  SHARE_TOKEN_PATTERN,
  glanceHashesMatch,
  glanceTokenMatches,
  issueGlanceToken,
  rotateGlanceToken,
  type Database,
} from "@ajinkyans/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "./http";
import { configured, workerEnv } from "./env";

export type GlanceDb = SupabaseClient<Database>;

type GlanceRow = { token_hash: string; created_by: string; rotated_at: string | null };

export function glanceService(): GlanceDb | null {
  const env = workerEnv();
  if (!configured(env) || !env.SUPABASE_SERVICE_ROLE_KEY || !env.GLANCE_TOKEN_SECRET) return null;
  return createServiceClient(env);
}

export function glanceSecret(): string | null {
  const secret = workerEnv().GLANCE_TOKEN_SECRET;
  return secret ? secret : null;
}

function canonicalRotatedAt(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

async function readRow(service: GlanceDb): Promise<GlanceRow | null> {
  const { data, error } = await service
    .from("archive_glance")
    .select("token_hash, created_by, rotated_at")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

async function tokenFromRow(secret: string, row: GlanceRow): Promise<string | null> {
  const issued = await issueGlanceToken({
    secret,
    createdBy: row.created_by,
    rotatedAt: canonicalRotatedAt(row.rotated_at),
  });
  if (!glanceHashesMatch(row.token_hash, issued.record.hash)) return null;
  return issued.token;
}

export async function ensureGlanceToken(service: GlanceDb, secret: string, userId: string): Promise<string | null> {
  const existing = await readRow(service);
  if (existing) return tokenFromRow(secret, existing);
  const issued = await issueGlanceToken({ secret, createdBy: userId, rotatedAt: null });
  const { error } = await service.from("archive_glance").insert({
    id: 1,
    token_hash: issued.record.hash,
    created_by: userId,
  });
  if (!error) return issued.token;
  const raced = await readRow(service);
  return raced ? tokenFromRow(secret, raced) : null;
}

export async function replaceGlanceToken(service: GlanceDb, secret: string): Promise<string | null> {
  const existing = await readRow(service);
  if (!existing) return null;
  const rotatedAt = new Date().toISOString();
  const issued = await rotateGlanceToken(
    { hash: existing.token_hash, createdBy: existing.created_by, rotatedAt: canonicalRotatedAt(existing.rotated_at) },
    { secret, rotatedAt },
  );
  const { error } = await service.from("archive_glance").update({ token_hash: issued.record.hash, rotated_at: rotatedAt }).eq("id", 1);
  if (error) return null;
  return issued.token;
}

export async function matchingGlanceHash(service: GlanceDb, cookie: string | null): Promise<string | null> {
  if (!cookie || !SHARE_HASH_PATTERN.test(cookie)) return null;
  const row = await readRow(service);
  if (!row || !glanceHashesMatch(row.token_hash, cookie)) return null;
  return row.token_hash;
}

export async function presentedGlanceHash(service: GlanceDb, token: string): Promise<string | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const row = await readRow(service);
  if (!row || !(await glanceTokenMatches(row.token_hash, token))) return null;
  return row.token_hash;
}

export function familyGlanceUrl(origin: string, token: string) {
  return `${origin}/g/${token}`;
}
