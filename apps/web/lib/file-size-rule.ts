// CLAUDE.md rule: no file over 300 lines unless the Single Responsibility
// Principle stops it being split, and then the file says so at the top.
export const MAX_LINES = 300;

const HEADER_LINES = 10;

export function needsSrpComment(source: string): boolean {
  const lines = source.replace(/\n$/, "").split("\n");
  if (lines.length <= MAX_LINES) return false;
  return !lines.slice(0, HEADER_LINES).some((line) => /\bSRP\b/.test(line));
}
