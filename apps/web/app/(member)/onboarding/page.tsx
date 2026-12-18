import { redirect } from "next/navigation";
import { ProfileForm } from "@/components/profile-form";
import { copy } from "@/content/copy";
import { onboardingPath } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: copy.profile.meTitle, robots: { index: false, follow: false } };

export default async function OnboardingPage() {
  const viewer = await getViewer();
  const elsewhere = onboardingPath(viewer);
  if (elsewhere) redirect(elsewhere);
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">{copy.profile.onboardingTitle}</h1>
      <p className="max-w-xl text-ink-900/80">
        {viewer.vouchingEnabled ? copy.profile.onboardingLede : copy.profile.openOnboardingLede}
      </p>
      <ProfileForm
        mode="create"
        profile={null}
        suggestedName={viewer.suggestedName}
        vouchingEnabled={viewer.vouchingEnabled}
      />
    </main>
  );
}
