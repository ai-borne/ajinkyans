"use client";

import { type ReactNode, use, useState } from "react";
import { PageShell } from "./page-shell";
import { PhotoToolsRoom } from "./photo-tools-room";

// The Feed and Batch layouts are part of their outlines, and this is the one script they need. Handed out from here, it comes
// with the shell on every member page. From its own file it would be fetched after the first tap, and hold the outline back.
export { FirstScreen } from "./first-screen";
// The same goes for the Settings layout and its list.
export { SettingsShell } from "./settings-shell";

/** What stands around a member's page: the header, the tab bar, and the room left for it. */
export type MemberFrame = { header: ReactNode; tabs: ReactNode; className?: string; footer?: boolean };

// A placeholder fetched ahead comes with no frame, so the server need not look the member up for it. The frame already on
// screen stays until the page itself arrives with its own, which the server may still be finishing.
export function MemberShell({ frame, children }: { frame: Promise<MemberFrame> | null; children: ReactNode }) {
  const [kept, setKept] = useState(frame);
  if (frame && frame !== kept) setKept(frame);
  const shown = frame ?? kept;
  return (
    <PhotoToolsRoom>
      <PageShell {...(shown ? use(shown) : {})}>{children}</PageShell>
    </PhotoToolsRoom>
  );
}
