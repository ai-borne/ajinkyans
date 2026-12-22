// Makes a thumbnail, and saves the picture's size, for every photograph that does not have them yet, and replaces a
// lossless WebP display file with the lossy JPEG an upload makes today (same 1600px size, same quality).
//
//   Dry run (reads, writes nothing, prints old and new sizes):  pnpm --filter web backfill:thumbnails
//   For real:                                                   pnpm --filter web backfill:thumbnails -- --apply
//   Turn a photograph that was stored sideways:                 pnpm --filter web backfill:thumbnails -- --fix-orientation=<photo-id>:<1-8>
//
// Needs the migration 20261218120000_photo_thumbnails applied first. Safe to run twice: a photograph that already
// has a thumbnail, a size and a JPEG display file is skipped. The master is read and never written, with ONE exception:
// a photograph named by --fix-orientation has its master, display file and thumbnail all remade turned the way that EXIF
// orientation says (the stored master carries no EXIF, so the orientation must be given), and its saved size swapped.
// A turned photograph gets a small marker file beside its pictures (photos/<id>/orientation-fix.json: the orientation and two
// hashes of the master, before and after). A second --fix-orientation for the same photograph is skipped, so it can never be
// turned twice, and a run that stopped part way is finished by running the same command again. The turn itself is exact (6 and 8
// are each other's undo, the rest undo themselves), but undoing one on purpose means removing that marker file from storage first.
// It is a dry run unless --apply is also given.
// The old display file stays in storage, so a photograph can be pointed back at it by setting display_key to its display.webp.
// Every save moves the photograph's updated_at (the migration 20261218180000_photo_versions adds it), and the image address carries
// it as its version, so browsers load the rewritten files from a new address. A fix saves the row a second time, after the
// master is written, so the version moves past the new master as well. Apply that migration before running this for real.
// The environment comes from .dev.vars (the package script loads it) or exported variables. Values are never printed.
// It reaches storage with a signed R2 key (lib/r2-s3.ts) because it runs here in Node, where the Worker's bucket binding does
// not exist. It is the only thing that needs that key: the Worker has none.
import { createClient } from "@supabase/supabase-js";
import { parseBackfillArgs } from "../lib/backfill-args";
import { encodeDerivedCopies, reorientPhoto } from "../lib/image-encode";
import { getPhotoObjectOverS3, putPhotoObjectOverS3 } from "../lib/r2-s3";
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

const args = parseBackfillArgs(process.argv.slice(2));
if (!args.ok) {
  console.error(args.message);
  process.exit(2);
}
const { apply, fixOrientation } = args;

const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`Missing environment variables: ${missing.join(", ")}`);
  process.exit(2);
}

const env = Object.fromEntries(REQUIRED.map((name) => [name, process.env[name]])) as Record<(typeof REQUIRED)[number], string>;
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
      const stored = await getPhotoObjectOverS3(env, key);
      return stored ? new Uint8Array(await new Response(stored.body).arrayBuffer()) : null;
    },
    objectSize: async (key) => {
      const stored = await getPhotoObjectOverS3(env, key);
      await stored?.body.cancel().catch(() => undefined);
      return stored?.size ?? null;
    },
    encodeCopies: encodeDerivedCopies,
    reorient: reorientPhoto,
    putObject: (key, bytes) => putPhotoObjectOverS3(env, key, bytes),
    saveRow: async (id, values) => {
      const { error } = await supabase.from("photos").update(values).eq("id", id);
      if (error) throw new Error("Could not save the photograph row");
    },
  },
  { apply, fixOrientation },
);

for (const line of formatBackfillReport(outcome, { apply })) console.log(line);
process.exitCode = outcome.summary.failed > 0 ? 1 : 0;
