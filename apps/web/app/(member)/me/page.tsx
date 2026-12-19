import { ProfileForm } from "@/components/profile-form";
import { ThemePicker } from "@/components/theme-picker";
import { copy } from "@/content/copy";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.profile.meTitle, robots: { index: false, follow: false } };

export default async function MePage() {
  const viewer = await requireVouched();
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-heading">{copy.profile.meTitle}</h1>
      <p className="text-small text-text-muted">{copy.profile.locked(viewer.profile!.school_number)}</p>
      <ProfileForm mode="edit" profile={viewer.profile} />
      <ThemePicker />
    </main>
  );
}
