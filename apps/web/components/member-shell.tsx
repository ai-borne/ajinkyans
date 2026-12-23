"use client";

import { type ReactNode, useState } from "react";
import { PageShell } from "./page-shell";

/** What stands around a member's page: the header, the tab bar, and the room left for it. */
export type MemberFrame = { header: ReactNode; tabs: ReactNode; className?: string };

// A placeholder fetched ahead comes with no frame, so the server need not look the member up for it. The frame already on
// screen stays until the page itself arrives with its own.
export function MemberShell({ frame, children }: { frame: MemberFrame | null; children: ReactNode }) {
  const [kept, setKept] = useState(frame);
  if (frame && frame !== kept) setKept(frame);
  return <PageShell {...(frame ?? kept)}>{children}</PageShell>;
}
