import exifr from "exifr";
import { LANDING_LICENCES, type LandingImage } from "../content/landing-photos.ts";

// The rules every landing picture must meet (plan Phase 13). Only licensed or own pictures; someone else's photograph
// names its author, its Commons file page, its licence and the credit the licence asks for; the folder and the list
// match one to one; and no photograph keeps EXIF, GPS or XMP data. The tests run these on the real list and folder.

// Under public/: where landing photographs are served from.
export const LANDING_FOLDER = "landing";

const COMMONS = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/;
const HTTPS = /^https:\/\/\S+$/;
const filled = (text: string) => text.trim().length > 0;

function entryProblems(image: LandingImage): string[] {
  const { file, licence } = image;
  if (!(LANDING_LICENCES as readonly string[]).includes(licence)) return [`${file}: licence "${licence}" is not allowed`];
  if (image.kind === "illustration") return licence === "own" ? [] : [`${file}: an illustration must be own work`];
  const problems = filled(image.alt) ? [] : [`${image.file}: no alt text`];
  if (image.licence === "own") return problems;
  if (!filled(image.author)) problems.push(`${image.file}: no author`);
  if (!COMMONS.test(image.source)) problems.push(`${image.file}: the source is not a Commons file page`);
  if (!HTTPS.test(image.licenceLink)) problems.push(`${image.file}: no licence link`);
  if (!filled(image.credit)) problems.push(`${image.file}: no credit line`);
  return problems;
}

/** Every way the list breaks the rules, given the names of the files in public/landing/. Empty when all is well. */
export function landingImageProblems(images: readonly LandingImage[], folderFiles: readonly string[]): string[] {
  const photos = images.filter((image) => image.kind === "photo").map((image) => image.file);
  const problems = images.flatMap(entryProblems);
  for (const file of new Set(photos)) {
    if (photos.filter((name) => name === file).length > 1) problems.push(`${file}: listed more than once`);
    if (!folderFiles.includes(file)) problems.push(`${file}: listed but not in public/${LANDING_FOLDER}/`);
  }
  for (const file of folderFiles) if (!photos.includes(file)) problems.push(`${file}: in public/${LANDING_FOLDER}/ but not listed`);
  return problems;
}

/** Empty when the picture carries no EXIF, GPS or XMP block; otherwise says which file still does, or cannot be read. */
export async function metadataProblems(name: string, bytes: Uint8Array): Promise<string[]> {
  let found: unknown;
  try {
    found = await exifr.parse(bytes, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, icc: false });
  } catch {
    return [`${name}: could not be read to check its metadata`];
  }
  const kept = typeof found === "object" && found !== null ? Object.keys(found) : [];
  return kept.length > 0 ? [`${name}: still carries metadata (${kept.join(", ")})`] : [];
}
