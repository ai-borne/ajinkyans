import { THUMB_TARGET_BYTES } from "@ajinkyans/core";
import type { EncodedPhoto } from "./image-encode";
import type { Orientation } from "./image-orientation";
import { checkFix, encodeMarker, sha256Hex } from "./orientation-fix-marker";
import { masterFormatOf, orientationFixKey, photoObjectKeys, storedDisplayKey, storedMasterKey, type MasterFormat } from "./r2";

export type BackfillPhoto = {
  id: string;
  display_key: string;
  master_key: string;
  thumb_key: string | null;
  width: number | null;
  height: number | null;
};

// Only the columns that change are sent. A photograph that has its thumbnail and needs a display file sends display_key alone.
export type BackfillSave = { thumb_key?: string; width?: number; height?: number; display_key?: string };

export type BackfillCopy = "thumbnail" | "display" | "master";

// Photographs to turn, by id, with the EXIF orientation their pixels are stored in. Only these have their master rewritten.
export type BackfillOptions = { apply: boolean; fixOrientation?: Readonly<Record<string, Orientation>> };

// Everything the backfill touches is passed in, so a test can run it against a stand-in database and bucket.
export type BackfillDeps = {
  listPhotos: () => Promise<BackfillPhoto[]>;
  readObject: (key: string) => Promise<Uint8Array | null>;
  objectSize: (key: string) => Promise<number | null>;
  // The display JPEG and the thumbnail, made from the stored master with the sizes and quality an upload uses.
  encodeCopies: (master: Uint8Array) => { display: Uint8Array; thumb: Uint8Array; width: number; height: number };
  // All three copies, turned the way an orientation says. The stored master carries no orientation of its own. The master
  // is made in the format the stored one has, because it is written back under the same key.
  reorient: (master: Uint8Array, orientation: Orientation, masterFormat: MasterFormat) => EncodedPhoto;
  putObject: (key: string, bytes: Uint8Array) => Promise<void>;
  saveRow: (id: string, values: BackfillSave) => Promise<void>;
};

export type BackfillResult = {
  id: string;
  status: "created" | "would-create" | "skipped" | "failed";
  reason?: string;
  width?: number;
  height?: number;
  // The files this photograph needs (dry run) or got (real run).
  copies?: BackfillCopy[];
  // For a photograph being turned: the orientation it is turned by, and the saved size before the turn (width and height are after).
  orientation?: Orientation;
  oldWidth?: number | null;
  oldHeight?: number | null;
  oldThumbBytes?: number | null;
  thumbBytes?: number;
  oldDisplayBytes?: number | null;
  newDisplayBytes?: number;
};

export type BackfillOutcome = {
  results: BackfillResult[];
  summary: { created: number; wouldCreate: number; skipped: number; failed: number };
};

function needsThumbnail(photo: BackfillPhoto, thumbKey: string): boolean {
  return photo.thumb_key !== thumbKey || photo.width == null || photo.height == null;
}

// A photograph keeps its lossless WebP display file until it is regenerated as the JPEG an upload makes today.
function needsDisplay(photo: BackfillPhoto, displayKey: string): boolean {
  return photo.display_key !== displayKey;
}

const REASON_MAX = 120;

// Only the kind of failure and a short message are kept. Any address, key or token is cut out first.
export function safeReason(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const message = error.message
    .replace(/\S*:\/\/\S*/g, "[address]")
    .replace(/\bBearer\s+\S+/gi, "[token]")
    .replace(/\beyJ[\w-]+(\.[\w-]+)*/g, "[token]")
    .trim();
  return `${error.name}: ${message}`.slice(0, REASON_MAX);
}

const REFRESH_FAILED =
  "photograph is already turned but its version was not refreshed; do not run the fix again, save the row once more instead";

const ALREADY_TURNED = "already turned by an earlier fix (its marker is stored); nothing was changed";

const AS_LIGHT_AS_IT_GETS = "its thumbnail cannot be made lighter";

const ALL_COPIES: BackfillCopy[] = ["master", "display", "thumbnail"];

function plannedCopies(photo: BackfillPhoto, keys: ReturnType<typeof photoObjectKeys>): BackfillCopy[] {
  const copies: BackfillCopy[] = [];
  if (needsThumbnail(photo, keys.thumb)) copies.push("thumbnail");
  if (needsDisplay(photo, keys.display)) copies.push("display");
  return copies;
}

// The stored thumbnail's weight when it is over the one aimed for, otherwise nothing.
async function heavierThanAimed(photo: BackfillPhoto, thumbKey: string, deps: BackfillDeps): Promise<number | null> {
  const bytes = photo.thumb_key === thumbKey ? await deps.objectSize(thumbKey) : null;
  return bytes != null && bytes > THUMB_TARGET_BYTES ? bytes : null;
}

async function backfillOne(photo: BackfillPhoto, deps: BackfillDeps, options: BackfillOptions): Promise<BackfillResult> {
  const keys = photoObjectKeys(photo.id);
  const orientation = options.fixOrientation?.[photo.id];
  // A photograph being turned is always remade, even when it has every file. Any other is remade only if one is missing.
  const copies = orientation ? ALL_COPIES : plannedCopies(photo, keys);
  // One that has every file is still remade if its thumbnail is heavier than a new upload's would be.
  const heavyThumb = copies.length === 0 ? await heavierThanAimed(photo, keys.thumb, deps) : null;
  if (heavyThumb != null) copies.push("thumbnail");
  if (copies.length === 0) return { id: photo.id, status: "skipped" };
  // Only keys built from the photograph's own id are read or written.
  const masterKey = storedMasterKey(photo.id, photo.master_key);
  const masterFormat = masterKey ? masterFormatOf(masterKey) : null;
  if (!masterKey || !masterFormat) return { id: photo.id, status: "failed", reason: "master key does not match the id" };
  if (storedDisplayKey(photo.id, photo.display_key) === null) {
    return { id: photo.id, status: "failed", reason: "display key does not match the id" };
  }
  try {
    const master = await deps.readObject(photo.master_key);
    if (!master) return { id: photo.id, status: "failed", reason: "master file is missing" };
    if (orientation) {
      // A photograph turned before is never turned again: its marker says so, in a dry run and a real one.
      const check = await checkFix(await deps.readObject(orientationFixKey(photo.id)), master);
      if (check.state === "done") return { id: photo.id, status: "skipped", reason: ALREADY_TURNED };
      if (check.state === "refused") return { id: photo.id, status: "failed", reason: check.reason };
    }
    const turned = orientation ? deps.reorient(master, orientation, masterFormat) : null;
    const made = turned ?? deps.encodeCopies(master);
    if (heavyThumb != null && made.thumb.byteLength >= heavyThumb) return { id: photo.id, status: "skipped", reason: AS_LIGHT_AS_IT_GETS };
    const detail = {
      copies,
      width: made.width,
      height: made.height,
      ...(heavyThumb != null ? { oldThumbBytes: heavyThumb } : {}),
      thumbBytes: made.thumb.byteLength,
      oldDisplayBytes: await deps.objectSize(photo.display_key),
      newDisplayBytes: made.display.byteLength,
      ...(orientation ? { orientation, oldWidth: photo.width, oldHeight: photo.height } : {}),
    };
    if (!options.apply) return { id: photo.id, status: "would-create", ...detail };
    // Every file is stored first and the row is changed last, in one save, so a photograph never points at a file that
    // is not there. The old display file is left in storage, so a regenerated photograph can be pointed back at it.
    const values: BackfillSave = {};
    if (copies.includes("thumbnail")) {
      await deps.putObject(keys.thumb, made.thumb);
      Object.assign(values, { thumb_key: keys.thumb, width: made.width, height: made.height });
    }
    if (copies.includes("display")) {
      await deps.putObject(keys.display, made.display);
      values.display_key = keys.display;
    }
    await deps.saveRow(photo.id, values);
    // A turned master is the one file that is overwritten, so it is written after everything else has succeeded. If it
    // fails, nothing else is lost, and running the same command again finishes the job: the master is still the old one.
    // The marker goes in first, with the master's hash before and after, so a later run can tell which of the two it finds.
    if (turned && orientation) {
      const before = await sha256Hex(master);
      await deps.putObject(orientationFixKey(photo.id), encodeMarker({ orientation, before, after: await sha256Hex(turned.master) }));
      await deps.putObject(masterKey, turned.master);
      // The master was overwritten after the row was saved, and the row's version moves whenever it is saved. Saving the
      // same values again moves it past the new master, so no browser keeps the old master under the new version.
      // If only this save fails the photograph is already turned. Its marker stops a second run from turning it back.
      try {
        await deps.saveRow(photo.id, values);
      } catch {
        return { id: photo.id, status: "failed", reason: REFRESH_FAILED };
      }
    }
    return { id: photo.id, status: "created", ...detail };
  } catch (error) {
    return { id: photo.id, status: "failed", reason: safeReason(error) };
  }
}

export async function backfillThumbnails(deps: BackfillDeps, options: BackfillOptions): Promise<BackfillOutcome> {
  const photos = await deps.listPhotos();
  const results: BackfillResult[] = [];
  for (const photo of photos) {
    results.push(await backfillOne(photo, deps, options).catch((error: unknown) => ({ id: photo.id, status: "failed" as const, reason: safeReason(error) })));
  }
  // A photograph named to be turned that is not in the database is a typo to report, not to ignore.
  const known = new Set(photos.map((photo) => photo.id));
  for (const id of Object.keys(options.fixOrientation ?? {})) {
    if (!known.has(id)) results.push({ id, status: "failed", reason: "no such photograph" });
  }
  const count = (status: BackfillResult["status"]) => results.filter((result) => result.status === status).length;
  return {
    results,
    summary: {
      created: count("created"),
      wouldCreate: count("would-create"),
      skipped: count("skipped"),
      failed: count("failed"),
    },
  };
}

function kilobytes(bytes: number | null | undefined): string {
  return bytes == null ? "unknown" : `${Math.round(bytes / 1024)} KB`;
}

// A turned photograph shows its saved size before and after, since the turn swaps width and height.
function sizeChange(result: BackfillResult): string {
  const now = `${result.width}x${result.height}`;
  return result.orientation && result.oldWidth != null ? `${result.oldWidth}x${result.oldHeight} -> ${now}` : now;
}

function weightChange(copy: "display" | "thumbnail", oldBytes: number | null | undefined, newBytes: number): string {
  return `${copy} ${kilobytes(oldBytes)} -> ${kilobytes(newBytes)}`;
}

// The display files that are (or would be) replaced, with a known old size: the total shows what the change is worth.
function displayTotals(results: BackfillResult[]): string | null {
  const replaced = results.filter(
    (result) => result.copies?.includes("display") && result.oldDisplayBytes != null && result.newDisplayBytes != null,
  );
  if (replaced.length === 0) return null;
  const sum = (pick: (result: BackfillResult) => number) => replaced.reduce((total, result) => total + pick(result), 0);
  const before = sum((result) => result.oldDisplayBytes ?? 0);
  const after = sum((result) => result.newDisplayBytes ?? 0);
  return `Display files: ${kilobytes(before)} -> ${kilobytes(after)} across ${replaced.length}`;
}

export function formatBackfillReport(outcome: BackfillOutcome, options: { apply: boolean }): string[] {
  const lines = [`Photo copies backfill (thumbnails and display files): ${options.apply ? "real run" : "dry run"}`];
  for (const result of outcome.results) {
    const parts: string[] = [result.id, result.status];
    if (result.copies) parts.push(result.copies.join(", "));
    if (result.thumbBytes != null) {
      parts.push(result.oldThumbBytes != null ? weightChange("thumbnail", result.oldThumbBytes, result.thumbBytes) : `thumbnail ${kilobytes(result.thumbBytes)}`);
    }
    if (result.copies?.includes("display") && result.newDisplayBytes != null) {
      parts.push(weightChange("display", result.oldDisplayBytes, result.newDisplayBytes));
    }
    if (result.orientation) parts.push(`fix orientation ${result.orientation}`);
    if (result.width != null) parts.push(sizeChange(result));
    if (result.reason) parts.push(result.reason);
    lines.push(`  ${parts.join("  ")}`);
  }
  const totals = displayTotals(outcome.results);
  if (totals) lines.push(totals);
  const { created, wouldCreate, skipped, failed } = outcome.summary;
  lines.push(
    options.apply
      ? `Total: created ${created}, skipped ${skipped}, failed ${failed}`
      : `Total: would create ${wouldCreate}, skipped ${skipped}, failed ${failed}. Nothing was written.`,
  );
  return lines;
}
