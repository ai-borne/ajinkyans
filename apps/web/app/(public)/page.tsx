import { redirect } from "next/navigation";
import { copy } from "@/content/copy";
import { LoginForm } from "@/components/login-form";
import { Card } from "@/components/ui/card";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { homeScreen } from "@/lib/home-screen";
import { homePath } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export default async function HomePage() {
  const viewer = await getViewer();
  const env = workerEnv();
  const next = homePath(viewer);
  if (next !== "/") redirect(next);
  const screen = homeScreen(viewer.vouchingEnabled);
  return (
    <main className="grid gap-6" data-home="">
      <section className="max-w-3xl">
        <p className="text-small font-medium uppercase tracking-[0.16em] text-maroon-800">{copy.home.eyebrow}</p>
        <h1 className="mt-2 text-4xl leading-tight text-maroon-950 sm:text-5xl">{copy.home.title}</h1>
        {screen.mode === "open" ? (
          <div className="mt-4 grid gap-3">
            {screen.lines.map((line) => (
              <p className="text-lg leading-7 text-ink-900/80" key={line}>
                {line}
              </p>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-lg leading-8 text-ink-900/80">{screen.lede}</p>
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
              <p className="mt-2 text-lg leading-7 text-ink-900/70">{point.body}</p>
            </Card>
          ))}
        </section>
      ) : null}
    </main>
  );
}
