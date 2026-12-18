import { photoIdPattern } from "@ajinkyans/core";
import { isOrientation, type Orientation } from "./image-orientation";

export const backfillUsage =
  "Options: --apply (write for real; without it this is a dry run) and --fix-orientation=<photo-id>:<1-8> " +
  "(turn that photograph the way EXIF orientation 1-8 says, repeat it for more photographs).";

export type BackfillArgs =
  | { ok: true; apply: boolean; fixOrientation: Record<string, Orientation> }
  | { ok: false; message: string };

const FIX_PREFIX = "--fix-orientation=";

// A fix is the whole photograph id and the orientation its pixels are stored in. 1 is refused: there is nothing to turn.
function parseFix(value: string): { id: string; orientation: Orientation } | null {
  const [id, orientation, ...rest] = value.split(":");
  if (rest.length > 0 || !id || !photoIdPattern.test(id) || !orientation || !/^\d$/.test(orientation)) return null;
  const parsed = Number(orientation);
  return isOrientation(parsed) && parsed !== 1 ? { id: id.toLowerCase(), orientation: parsed } : null;
}

// Reads the command line. A message never repeats what was typed, since it may be pasted somewhere.
export function parseBackfillArgs(argv: readonly string[]): BackfillArgs {
  const refuse = (): BackfillArgs => ({ ok: false, message: backfillUsage });
  let apply = false;
  const fixOrientation: Record<string, Orientation> = {};
  // pnpm passes on the lone -- that separates its own options from the script's. It is accepted once, first.
  const options = argv[0] === "--" ? argv.slice(1) : argv;
  for (const argument of options) {
    if (argument === "--apply") {
      if (apply) return refuse();
      apply = true;
    } else if (argument.startsWith(FIX_PREFIX)) {
      const fix = parseFix(argument.slice(FIX_PREFIX.length));
      if (!fix || fix.id in fixOrientation) return refuse();
      fixOrientation[fix.id] = fix.orientation;
    } else {
      return refuse();
    }
  }
  return { ok: true, apply, fixOrientation };
}
