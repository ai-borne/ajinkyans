import type { ReactNode } from "react";
import { SettingsShell } from "@/components/member-shell";
import { gateMember } from "@/lib/member-gate";
import { settingsSections } from "@/lib/settings-sections";
import type { SettingsRow } from "@/view-models/use-settings-list";

// The check for every Settings page, and the list around them. The list is the member's own (their role adds to it), so an outline
// fetched ahead, for which nobody is looked up, comes without one. The list page and its outline are in (list), so that outline is
// not around the sections too: their own layout has to refuse a wrong address before anything is sent.
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  let rows: SettingsRow[] | null = null;
  await gateMember((viewer) => {
    rows = settingsSections(viewer).map(({ id, title, href }) => ({ id, title, href }));
  });
  return <SettingsShell rows={rows}>{children}</SettingsShell>;
}
