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
