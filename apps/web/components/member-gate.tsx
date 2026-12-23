import type { ReactNode } from "react";
import { isPlaceholderRequest } from "@/lib/placeholder-request-server";
import { requireVouched } from "@/lib/viewer";

// The layout beside each member screen's loading.tsx. It is finished before the placeholder is sent, so someone who may
// not be here gets the server's own redirect and never sees the screen's frame. The page checks again for itself, which is
// why a placeholder fetched ahead, with no page in it, needs no check.
export async function MemberGate({ children }: { children: ReactNode }) {
  if (!(await isPlaceholderRequest())) await requireVouched();
  return children;
}
