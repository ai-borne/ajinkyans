import { redirect } from "next/navigation";
import { copy } from "@/content/copy";
import { LandingCounts } from "@/components/landing-counts";
import { LandingIllustration } from "@/components/landing-illustration";
import { LoginForm } from "@/components/login-form";
import { Card } from "@/components/ui/card";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { homeScreen } from "@/lib/home-screen";
import { homePath } from "@/lib/member-route";
import { readPublicCounts } from "@/lib/public-counts-server";
import { getViewer } from "@/lib/viewer";

export default async function HomePage() {
  const viewer = await getViewer();
  const env = workerEnv();
  const next = homePath(viewer);
  if (next !== "/") redirect(next);
  const screen = homeScreen(viewer.vouchingEnabled);
  const counts = await readPublicCounts();
  return (
    <main className="grid gap-6" data-home="">
      <figure className="overflow-hidden rounded-lg border border-border-subtle">
        <LandingIllustration />
      </figure>
      <section className="max-w-3xl">
        <p className="text-small font-medium uppercase tracking-[0.16em] text-accent">{copy.home.eyebrow}</p>
        <h1 className="mt-2 text-4xl leading-tight text-heading sm:text-5xl">{copy.home.title}</h1>
        <LandingCounts counts={counts} />
        {screen.mode === "open" ? (
          <div className="mt-4 grid gap-3">
            {screen.lines.map((line) => (
              <p className="text-lg leading-7 text-text-muted" key={line}>
                {line}
              </p>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-lg leading-8 text-text-muted">{screen.lede}</p>
        )}
        <div className="mt-4">
          <LoginForm label={screen.button} siteKey={env.TURNSTILE_SITE_KEY ?? ""} supabase={browserConfig(env)} />
        </div>
      </section>
      {screen.mode === "vouching" ? (
        <section className="grid gap-4 sm:grid-cols-3">
          {screen.points.map((point) => (
            <Card className="p-5" key={point.title}>
              <h2 className="text-xl">{point.title}</h2>
              <p className="mt-2 text-lg leading-7 text-text-muted">{point.body}</p>
            </Card>
          ))}
        </section>
      ) : null}
    </main>
  );
}
