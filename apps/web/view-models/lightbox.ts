export function lightboxAfterKey(key: string, index: number, count: number): number | null {
  if (count < 1) return null;
  if (key === "Escape") return null;
  if (key === "ArrowRight") return Math.min(count - 1, index + 1);
  if (key === "ArrowLeft") return Math.max(0, index - 1);
  return index;
}
