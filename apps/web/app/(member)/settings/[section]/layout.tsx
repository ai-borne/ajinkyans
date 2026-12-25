import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { SettingsPane } from "@/components/settings-pane";
import { gateMember } from "@/lib/member-gate";
import { settingsPage } from "@/lib/settings-sections";

// The section's title, for the page and for its outline. An address with no section is refused here, before an outline is sent.
export default async function SectionLayout({ children, params }: { children: ReactNode; params: Promise<{ section: string }> }) {
  await gateMember();
  const section = settingsPage((await params).section);
  if (!section) notFound();
  return <SettingsPane title={section.title}>{children}</SettingsPane>;
}
