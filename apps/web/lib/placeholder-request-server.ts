import { headers } from "next/headers";
import { asksOnlyForPlaceholder } from "./placeholder-request";

/** Whether the request being answered wants only a screen's placeholder. */
export async function isPlaceholderRequest(): Promise<boolean> {
  return asksOnlyForPlaceholder(await headers());
}
