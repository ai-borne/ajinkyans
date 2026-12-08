import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { getViewer } from "@/lib/viewer";

export const metadata = { robots: { index: false, follow: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const viewer = await getViewer();
  if (viewer.userId) redirect(viewer.profile ? "/enter" : "/onboarding");
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">{copy.login.title}</h1>
      <p className="max-w-xl text-ink-900/80">{copy.login.lede}</p>
      <LoginForm siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} error={params.error} />
    </main>
  );
}
