export type PhotographOrder = {
  capture_on: string | null;
  created_at: string;
  id: string;
};

export type PhotoCursor = {
  captureOn: string | null;
  createdAt: string;
  id: string;
};

export function comparePhotographs(a: PhotographOrder, b: PhotographOrder): number {
  if (a.capture_on == null && b.capture_on != null) return 1;
  if (a.capture_on != null && b.capture_on == null) return -1;
  if (a.capture_on != null && b.capture_on != null && a.capture_on !== b.capture_on) {
    return a.capture_on < b.capture_on ? -1 : 1;
  }
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

export function cursorFromPhotograph(photo: PhotographOrder): PhotoCursor {
  return { captureOn: photo.capture_on, createdAt: photo.created_at, id: photo.id };
}

export function isAfterPhotographCursor(photo: PhotographOrder, cursor: PhotographOrder): boolean {
  return comparePhotographs(photo, cursor) > 0;
}

function captureYearOf(captureOn: string | null): number | null {
  if (!captureOn) return null;
  const match = /^(\d{4})-\d{2}-\d{2}/.exec(captureOn);
  return match ? Number(match[1]) : null;
}

export function groupPhotographsByCaptureYear<T extends { capture_on: string | null }>(photos: readonly T[]) {
  const groups: { year: number | null; photos: T[] }[] = [];
  for (const photo of photos) {
    const year = captureYearOf(photo.capture_on);
    const last = groups.at(-1);
    if (last && last.year === year) last.photos.push(photo);
    else groups.push({ year, photos: [photo] });
  }
  return groups;
}
