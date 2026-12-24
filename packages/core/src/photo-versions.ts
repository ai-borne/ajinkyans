import { isHeldStatus } from "./moderation";

// What a card learns about its files: when they last changed, and the master's size in pixels (Phase 1). Also whether
// the photograph is held for review, so a member can be told which of their own photographs others cannot see yet.
// `held` is null when the status could not be read, and a screen marks a card only when it is true.
export type PhotoFileFacts = {
  updated_at: string | null;
  width: number | null;
  height: number | null;
  held: boolean | null;
};
export type WithVersion<T> = T & PhotoFileFacts;

function wholePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

// The facts from the call that listed the photograph. The image address is versioned by the first, and a gallery keeps each
// photograph's shape from the second. The two sizes are saved together or not at all, and anything else is treated as not
// known, never as a guess: the photograph is then shown all the same, under an address the server checks every time.
export function factsFromRow(row: { updated_at?: unknown; width?: unknown; height?: unknown; moderation_status?: unknown }): PhotoFileFacts {
  const sized = wholePositive(row.width) && wholePositive(row.height);
  return {
    updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
    width: sized ? (row.width as number) : null,
    height: sized ? (row.height as number) : null,
    held: isHeldStatus(row.moderation_status),
  };
}
