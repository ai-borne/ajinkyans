import Link from "next/link";
import { copy } from "@/content/copy";
import { LoginForm } from "@/components/login-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { workerEnv } from "@/lib/env";
import { getViewer } from "@/lib/viewer";

export default async function HomePage() {
  const viewer = await getViewer();
  const lede = viewer.vouchingEnabled ? copy.home.lede : copy.home.openLede;
  const points = viewer.vouchingEnabled ? copy.home.points : copy.home.openPoints;
  return (
    <main className="grid gap-10">
      <section className="max-w-3xl">
        <p className="text-sm font-medium uppercase tracking-[0.16em] text-gold-500">{copy.home.eyebrow}</p>
        <h1 className="mt-3 text-4xl leading-tight text-maroon-950 sm:text-5xl">{copy.home.title}</h1>
        <p className="mt-4 text-lg leading-8 text-ink-900/80">{lede}</p>
        <div className="mt-6">
          {viewer.profile ? (
            <Button asChild>
              <Link href="/enter">{copy.home.enter}</Link>
            </Button>
          ) : viewer.userId ? (
            <Button asChild>
              <Link href="/onboarding">{copy.home.finish}</Link>
            </Button>
          ) : (
            <LoginForm siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} />
          )}
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-3">
        {points.map((point) => (
          <Card key={point.title} className="p-5">
            <h2 className="text-xl">{point.title}</h2>
            <p className="mt-2 text-sm leading-6 text-ink-900/70">{point.body}</p>
          </Card>
        ))}
      </section>
    </main>
  );
}
