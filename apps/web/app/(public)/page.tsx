import { redirect } from "next/navigation";
import { readVouchingEnabled } from "@ajinkyans/core";
import { LandingIllustration } from "@/components/landing-illustration";
import { LoginForm } from "@/components/login-form";
import { PageTitle } from "@/components/ui/page-title";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { homePath } from "@/lib/member-route";
import { readPublicCounts, readVouchingFlag } from "@/lib/public-facts-server";
import { getSignedIn } from "@/lib/viewer";
import { homeScreen } from "@/view-models/home-screen";

const NEED_TITLE_ID = "home-need";

export default async function HomePage() {
  // Both questions leave together, before it is known who is looking. A member is sent on without waiting for either.
  const facts = Promise.all([readPublicCounts(), readVouchingFlag()]);
  const viewer = await getSignedIn();
  if (viewer) redirect(homePath(viewer));
  const [counts, vouching] = await facts;
  const env = workerEnv();
  const screen = homeScreen({ counts, vouchingEnabled: readVouchingEnabled(vouching) });
  return (
    <main className="grid gap-grid-3 lg:grid-cols-2 lg:items-center lg:gap-grid-6 lg:py-grid-4" data-home="">
      <figure className="overflow-hidden rounded-lg border border-border-subtle lg:order-last">
        <LandingIllustration />
      </figure>
      <div className="max-w-reading">
        <PageTitle className="text-front">{screen.title}</PageTitle>
        {screen.counts ? (
          <p className="mt-3 text-base font-medium text-text" data-landing-counts="">
            {screen.counts}
          </p>
        ) : null}
        <div className="mt-3 grid gap-grid-1">
          {screen.lines.map((line) => (
            <p className="text-lg leading-7 text-text-muted" key={line}>
              {line}
            </p>
          ))}
        </div>
        <div className="mt-4">
          <LoginForm label={screen.button} siteKey={env.TURNSTILE_SITE_KEY ?? ""} supabase={browserConfig(env)} />
        </div>
        <section className="mt-6">
          <h2 className="text-xl" id={NEED_TITLE_ID}>
            {screen.need.title}
          </h2>
          <ul aria-labelledby={NEED_TITLE_ID} className="mt-2 grid list-disc gap-grid-1 pl-grid-3 text-base text-text-muted">
            {screen.need.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
