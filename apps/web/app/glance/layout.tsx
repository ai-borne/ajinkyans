import { AppProviders } from "@/components/providers";
import { PageShell } from "@/components/page-shell";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";

// The family link's page: the gallery needs the providers, but nobody here is a member, so there is no sign-in
// lookup and no member header.
export default function GlanceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <AppProviders config={browserConfig(workerEnv())}>
      <PageShell>{children}</PageShell>
    </AppProviders>
  );
}
