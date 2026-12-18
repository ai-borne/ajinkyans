import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { copy } from "@/content/copy";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { homePath, loginErrorCopy } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { robots: { index: false, follow: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const env = workerEnv();
  const viewer = await getViewer();
  const next = homePath(viewer);
  if (next !== "/") redirect(next);
  const notice = loginErrorCopy(params.error);
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">{copy.login.title}</h1>
      <p className="max-w-xl text-ink-900/80">{copy.login.lede}</p>
      {notice ? <p className="text-base text-maroon-800">{notice}</p> : null}
      <LoginForm siteKey={env.TURNSTILE_SITE_KEY ?? ""} supabase={browserConfig(env)} />
    </main>
  );
}
