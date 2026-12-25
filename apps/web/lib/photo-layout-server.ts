import { cookies } from "next/headers";
import type { PhotoLayout } from "./photo-layout";
import { readLayoutCookie } from "./photo-layout-cookie";

/** The layout this browser last chose, for the server to draw its photographs in from the start. */
export async function readPhotoLayout(): Promise<PhotoLayout> {
  const sent = await cookies();
  return readLayoutCookie((name) => sent.get(name)?.value);
}
