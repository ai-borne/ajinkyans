import { redirect } from "next/navigation";
import { ProfileForm } from "@/components/profile-form";
import { copy } from "@/content/copy";
import { onboardingPath } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: copy.profile.onboardingTitle, robots: { index: false, follow: false } };

export default async function OnboardingPage() {
  const viewer = await getViewer();
  const elsewhere = onboardingPath(viewer);
  if (elsewhere) redirect(elsewhere);
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-heading">{copy.profile.onboardingTitle}</h1>
      <p className="max-w-xl text-text-muted">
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
