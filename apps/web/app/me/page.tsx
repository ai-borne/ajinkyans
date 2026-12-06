import { ProfileForm } from "@/components/profile-form";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: "Profile", robots: { index: false, follow: false } };

export default async function MePage() {
  const viewer = await requireVouched();
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">Your profile</h1>
      <p className="text-sm text-ink-900/70">School No. {viewer.profile!.school_number} is locked.</p>
      <ProfileForm mode="edit" profile={viewer.profile} />
    </main>
  );
}
