import { LoginForm } from "@/components/login-form";
import { workerEnv } from "@/lib/env";

export const metadata = { robots: { index: false, follow: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">Sign in</h1>
      <p className="max-w-xl text-ink-900/80">Google is the only sign-in. You will add your school number on the next screen.</p>
      <LoginForm siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} error={params.error} />
    </main>
  );
}
