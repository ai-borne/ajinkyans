import { headers } from "next/headers";
import { asksForWholePage, asksOnlyForPlaceholder } from "./placeholder-request";

/** Whether the request being answered wants only a screen's placeholder. */
export async function isPlaceholderRequest(): Promise<boolean> {
  return asksOnlyForPlaceholder(await headers());
}

/** Whether a page is being opened by its address, and not from inside the app. */
export async function isWholePageRequest(): Promise<boolean> {
  return asksForWholePage(await headers());
}
