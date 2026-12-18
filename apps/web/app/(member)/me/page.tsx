import { ProfileForm } from "@/components/profile-form";
import { copy } from "@/content/copy";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.profile.meTitle, robots: { index: false, follow: false } };

export default async function MePage() {
  const viewer = await requireVouched();
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">{copy.profile.meTitle}</h1>
      <p className="text-small text-ink-900/70">{copy.profile.locked(viewer.profile!.school_number)}</p>
      <ProfileForm mode="edit" profile={viewer.profile} />
    </main>
  );
}
