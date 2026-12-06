export function canDeletePhoto(input: {
  role: string;
  captainYears: Iterable<number>;
  batchYear: number | null;
  uploaderPassoutYear: number | null;
}): boolean {
  if (input.role === "admin") return true;
  const years = new Set(input.captainYears);
  if (input.batchYear != null && years.has(input.batchYear)) return true;
  return input.uploaderPassoutYear != null && years.has(input.uploaderPassoutYear);
}
