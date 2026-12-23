import { isPlaceholderRequest } from "./placeholder-request-server";
import { requireVouched, type Viewer } from "./viewer";

/**
 * The check a layout makes before the outline beside it (loading.tsx) is sent, while the server can still answer with a real
 * redirect or not-found: that this member may be here and, through `check`, whatever else the page itself would refuse. The
 * page checks again for itself, which is why an outline fetched ahead, with no page in it, needs no check.
 */
export async function gateMember(check?: (viewer: Viewer) => void | Promise<void>): Promise<void> {
  if (await isPlaceholderRequest()) return;
  const viewer = await requireVouched();
  await check?.(viewer);
}
