import { redirect } from "next/navigation";
import { LandingIllustration } from "@/components/landing-illustration";
import { LoginForm } from "@/components/login-form";
import { PageTitle } from "@/components/ui/page-title";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { homePath } from "@/lib/member-route";
import { readPublicCounts } from "@/lib/public-facts-server";
import { getSignedIn } from "@/lib/viewer";
import { homeScreen } from "@/view-models/home-screen";

export default async function HomePage() {
  // The question leaves before it is known who is looking. A member is sent on without waiting for it.
  const counts = readPublicCounts();
  const viewer = await getSignedIn();
  if (viewer) redirect(homePath(viewer));
  const env = workerEnv();
  const screen = homeScreen(await counts);
  // On a phone the drawing runs edge to edge under the header. On a laptop it stands in a frame beside the words. The last line
  // goes to the bottom of the screen with the footer, and any spare room is above it.
  return (
    <main className="flex min-w-0 grow flex-col gap-grid-2" data-home="">
      <div className="grid gap-grid-3 lg:grow lg:grid-cols-2 lg:items-center lg:gap-grid-6">
        <figure className="-mx-gutter -mt-4 overflow-hidden border-border-subtle lg:order-last lg:mx-0 lg:mt-0 lg:rounded-lg lg:border">
          <LandingIllustration />
        </figure>
        <div className="grid max-w-reading gap-grid-2">
          <PageTitle className="text-front text-balance">{screen.title}</PageTitle>
          {screen.counts ? (
            <p className="text-base font-medium text-text" data-landing-counts="">
              {screen.counts}
            </p>
          ) : null}
          <LoginForm label={screen.button} siteKey={env.TURNSTILE_SITE_KEY ?? ""} supabase={browserConfig(env)} />
        </div>
      </div>
      <p className="mt-auto text-lg text-text-muted">{screen.line}</p>
    </main>
  );
}
