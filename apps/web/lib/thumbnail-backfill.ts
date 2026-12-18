import { legacyDisplayKey, photoObjectKeys } from "./r2";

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

export type BackfillCopy = "thumbnail" | "display";

// Everything the backfill touches is passed in, so a test can run it against a stand-in database and bucket.
export type BackfillDeps = {
  listPhotos: () => Promise<BackfillPhoto[]>;
  readObject: (key: string) => Promise<Uint8Array | null>;
  objectSize: (key: string) => Promise<number | null>;
  // The display JPEG and the thumbnail, made from the stored master with the sizes and quality an upload uses.
  encodeCopies: (master: Uint8Array) => { display: Uint8Array; thumb: Uint8Array; width: number; height: number };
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

async function backfillOne(photo: BackfillPhoto, deps: BackfillDeps, apply: boolean): Promise<BackfillResult> {
  const keys = photoObjectKeys(photo.id);
  const copies: BackfillCopy[] = [];
  if (needsThumbnail(photo, keys.thumb)) copies.push("thumbnail");
  if (needsDisplay(photo, keys.display)) copies.push("display");
  if (copies.length === 0) return { id: photo.id, status: "skipped" };
  // Only keys built from the photograph's own id are read or written. The master is read and never written.
  if (photo.master_key !== keys.master) return { id: photo.id, status: "failed", reason: "master key does not match the id" };
  if (copies.includes("display") && photo.display_key !== legacyDisplayKey(photo.id)) {
    return { id: photo.id, status: "failed", reason: "display key does not match the id" };
  }
  try {
    const master = await deps.readObject(photo.master_key);
    if (!master) return { id: photo.id, status: "failed", reason: "master file is missing" };
    const made = deps.encodeCopies(master);
    const detail = {
      copies,
      width: made.width,
      height: made.height,
      thumbBytes: made.thumb.byteLength,
      oldDisplayBytes: await deps.objectSize(photo.display_key),
      newDisplayBytes: made.display.byteLength,
    };
    if (!apply) return { id: photo.id, status: "would-create", ...detail };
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
    return { id: photo.id, status: "created", ...detail };
  } catch (error) {
    return { id: photo.id, status: "failed", reason: safeReason(error) };
  }
}

export async function backfillThumbnails(deps: BackfillDeps, options: { apply: boolean }): Promise<BackfillOutcome> {
  const photos = await deps.listPhotos();
  const results: BackfillResult[] = [];
  for (const photo of photos) results.push(await backfillOne(photo, deps, options.apply));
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

function displayChange(oldBytes: number | null | undefined, newBytes: number): string {
  return `display ${kilobytes(oldBytes)} -> ${kilobytes(newBytes)}`;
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
    if (result.thumbBytes != null) parts.push(`thumbnail ${kilobytes(result.thumbBytes)}`);
    if (result.copies?.includes("display") && result.newDisplayBytes != null) {
      parts.push(displayChange(result.oldDisplayBytes, result.newDisplayBytes));
    }
    if (result.width != null) parts.push(`${result.width}x${result.height}`);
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
