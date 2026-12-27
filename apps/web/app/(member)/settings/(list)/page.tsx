import { SettingsPane } from "@/components/settings-pane";
import { SettingsSection } from "@/components/settings-section";
import { copy } from "@/content/copy";
import { settingsPage } from "@/lib/settings-sections";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.nav.settings, robots: { index: false, follow: false } };

// The list is in the layout. A wide screen has the member's profile beside it; on a phone the list is all there is.
export default async function SettingsPage() {
  const viewer = await requireVouched();
  const profile = settingsPage("profile")!;
  return (
    <SettingsPane title={profile.title} besideList>
      <SettingsSection section={profile} profile={viewer.profile!} signIns={viewer.signIns} />
    </SettingsPane>
  );
}
