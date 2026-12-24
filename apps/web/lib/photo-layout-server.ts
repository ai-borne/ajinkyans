import { cookies } from "next/headers";
import { PHOTO_LAYOUT_COOKIE, parsePhotoLayout, type PhotoLayout } from "./photo-layout";

/** The layout this browser last chose, for the server to draw its photographs in from the start. */
export async function readPhotoLayout(): Promise<PhotoLayout> {
  return parsePhotoLayout((await cookies()).get(PHOTO_LAYOUT_COOKIE)?.value);
}
