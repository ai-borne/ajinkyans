import { photoObjectKeys } from "./r2";

export type BackfillPhoto = {
  id: string;
  display_key: string;
  master_key: string;
  thumb_key: string | null;
  width: number | null;
  height: number | null;
};

export type BackfillSave = { thumb_key: string; width: number; height: number };

// Everything the backfill touches is passed in, so a test can run it against a stand-in database and bucket.
export type BackfillDeps = {
  listPhotos: () => Promise<BackfillPhoto[]>;
  readObject: (key: string) => Promise<Uint8Array | null>;
  objectSize: (key: string) => Promise<number | null>;
  encodeThumbnail: (master: Uint8Array) => { thumb: Uint8Array; width: number; height: number };
  putObject: (key: string, bytes: Uint8Array) => Promise<void>;
  saveRow: (id: string, values: BackfillSave) => Promise<void>;
};

export type BackfillResult = {
  id: string;
  status: "created" | "would-create" | "skipped" | "failed";
  reason?: string;
  width?: number;
  height?: number;
  thumbBytes?: number;
  displayBytes?: number | null;
};

export type BackfillOutcome = {
  results: BackfillResult[];
  summary: { created: number; wouldCreate: number; skipped: number; failed: number };
};

function needsThumbnail(photo: BackfillPhoto, thumbKey: string): boolean {
  return photo.thumb_key !== thumbKey || photo.width == null || photo.height == null;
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
  if (!needsThumbnail(photo, keys.thumb)) return { id: photo.id, status: "skipped" };
  // Only a master built from the photograph's own id is read, and the thumbnail goes to the key built from the same id.
  if (photo.master_key !== keys.master) return { id: photo.id, status: "failed", reason: "master key does not match the id" };
  try {
    const master = await deps.readObject(photo.master_key);
    if (!master) return { id: photo.id, status: "failed", reason: "master file is missing" };
    const made = deps.encodeThumbnail(master);
    const detail = {
      width: made.width,
      height: made.height,
      thumbBytes: made.thumb.byteLength,
      displayBytes: await deps.objectSize(photo.display_key),
    };
    if (!apply) return { id: photo.id, status: "would-create", ...detail };
    // The file is stored first, so a photograph never points at a thumbnail that is not there.
    await deps.putObject(keys.thumb, made.thumb);
    await deps.saveRow(photo.id, { thumb_key: keys.thumb, width: made.width, height: made.height });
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
  return bytes == null ? "unknown" : `${(bytes / 1024).toFixed(0)} KB`;
}

export function formatBackfillReport(outcome: BackfillOutcome, options: { apply: boolean }): string[] {
  const lines = [options.apply ? "Thumbnail backfill: real run" : "Thumbnail backfill: dry run"];
  for (const result of outcome.results) {
    const parts: string[] = [result.id, result.status];
    if (result.thumbBytes != null) parts.push(`thumbnail ${kilobytes(result.thumbBytes)}`);
    if (result.displayBytes !== undefined) parts.push(`display file now ${kilobytes(result.displayBytes)}`);
    if (result.width != null) parts.push(`${result.width}x${result.height}`);
    if (result.reason) parts.push(result.reason);
    lines.push(`  ${parts.join("  ")}`);
  }
  const { created, wouldCreate, skipped, failed } = outcome.summary;
  lines.push(
    options.apply
      ? `Total: created ${created}, skipped ${skipped}, failed ${failed}`
      : `Total: would create ${wouldCreate}, skipped ${skipped}, failed ${failed}. Nothing was written.`,
  );
  return lines;
}
