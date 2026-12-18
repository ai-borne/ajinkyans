// Makes a thumbnail, and saves the picture's size, for every photograph that does not have them yet, and replaces a
// lossless WebP display file with the lossy JPEG an upload makes today (same 1600px size, same quality).
//
//   Dry run (reads, writes nothing, prints old and new sizes):  pnpm --filter web backfill:thumbnails
//   For real:                                                   pnpm --filter web backfill:thumbnails -- --apply
//
// Needs the migration 20261218120000_photo_thumbnails applied first. Safe to run twice: a photograph that already
// has a thumbnail, a size and a JPEG display file is skipped. The master is read and never written. The old display
// file stays in storage, so a photograph can be pointed back at it by setting display_key to its display.webp.
// Supply the environment with `node --env-file=<file>` or by exporting the variables. Values are never printed.
import { createClient } from "@supabase/supabase-js";
import type { CloudflareEnv } from "../lib/env";
import { encodeDerivedCopies } from "../lib/image-encode";
import { getPhotoObject, putPhotoObject } from "../lib/r2";
import { backfillThumbnails, formatBackfillReport, type BackfillPhoto } from "../lib/thumbnail-backfill";

const REQUIRED = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
] as const;
const PAGE = 500;
const UNDEFINED_COLUMN = "42703";

const unknownArguments = process.argv.slice(2).filter((argument) => argument !== "--apply");
if (unknownArguments.length > 0) {
  console.error("Only one option is accepted: --apply. Without it this is a dry run.");
  process.exit(2);
}
const apply = process.argv.includes("--apply");

const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`Missing environment variables: ${missing.join(", ")}`);
  process.exit(2);
}

const env = Object.fromEntries(REQUIRED.map((name) => [name, process.env[name]])) as unknown as CloudflareEnv;
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function listPhotos(): Promise<BackfillPhoto[]> {
  const photos: BackfillPhoto[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("photos")
      .select("id, display_key, master_key, thumb_key, width, height")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) {
      if (error.code === UNDEFINED_COLUMN) {
        console.error("The photos table has no thumb_key, width and height yet. Apply 20261218120000_photo_thumbnails first.");
        process.exit(2);
      }
      throw new Error("Could not list photographs");
    }
    photos.push(...data);
    if (data.length < PAGE) return photos;
  }
}

const outcome = await backfillThumbnails(
  {
    listPhotos,
    readObject: async (key) => {
      const stored = await getPhotoObject(env, key);
      return stored ? new Uint8Array(await new Response(stored.body).arrayBuffer()) : null;
    },
    objectSize: async (key) => {
      const stored = await getPhotoObject(env, key);
      await stored?.body.cancel().catch(() => undefined);
      return stored?.size ?? null;
    },
    encodeCopies: encodeDerivedCopies,
    putObject: (key, bytes) => putPhotoObject(env, key, bytes),
    saveRow: async (id, values) => {
      const { error } = await supabase.from("photos").update(values).eq("id", id);
      if (error) throw new Error("Could not save the photograph row");
    },
  },
  { apply },
);

for (const line of formatBackfillReport(outcome, { apply })) console.log(line);
process.exitCode = outcome.summary.failed > 0 ? 1 : 0;
