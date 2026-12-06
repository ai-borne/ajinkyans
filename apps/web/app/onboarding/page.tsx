import { redirect } from "next/navigation";
import { ProfileForm } from "@/components/profile-form";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Your profile", robots: { index: false, follow: false } };

export default async function OnboardingPage() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/login");
  if (viewer.profile?.status === "vouched") redirect("/archive");
  if (viewer.profile?.status === "pending") redirect("/waiting");
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">Your school number</h1>
      <p className="max-w-xl text-ink-900/80">
        This is how batchmates will recognise you. The school number locks once someone vouches for you.
      </p>
      <ProfileForm mode="create" profile={null} />
    </main>
  );
}
