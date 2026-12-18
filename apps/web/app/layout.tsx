import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppProviders } from "@/components/providers";
import { BottomTabs } from "@/components/bottom-tabs";
import { ServiceWorkerRegister } from "@/components/service-worker";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { hasArchiveAccess } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { captainReviewOn, configured, workerEnv } from "@/lib/env";
import { unreadCount } from "@/lib/notices";
import { getViewer } from "@/lib/viewer";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: copy.meta.title, template: `%s · ${copy.meta.title}` },
  description: copy.meta.description,
  metadataBase: new URL("https://ajinkyans.com"),
  openGraph: {
    title: copy.meta.title,
    description: copy.meta.social,
    url: "https://ajinkyans.com",
    siteName: "Ajinkyans",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  manifest: "/manifest.webmanifest",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const env = workerEnv();
  const glancePage = (await headers()).get("x-ajinkyans-glance") === "1";
  const viewer = glancePage ? null : await getViewer();
  const open = viewer ? hasArchiveAccess(viewer.profile?.status, viewer.vouchingEnabled) : false;
  const unread = viewer && open && viewer.userId ? await unreadCount(viewer.userId) : 0;
  const ready = configured(env);
  return (
    <html lang="en">
      <body suppressHydrationWarning className={open ? "max-md:pb-tab-bar" : undefined}>
        <AppProviders url={ready ? env.SUPABASE_URL : ""} anonKey={ready ? env.SUPABASE_ANON_KEY : ""}>
          <ServiceWorkerRegister />
          {viewer ? (
            <SiteHeader
              role={viewer.profile?.role ?? null}
              open={open}
              signedIn={viewer.userId != null}
              hasProfile={viewer.profile != null}
              unread={unread}
              vouchingEnabled={viewer.vouchingEnabled}
              captainReview={captainReviewOn()}
            />
          ) : null}
          <div className="peer mx-auto min-h-[70vh] max-w-6xl px-4 py-8 has-[[data-home]]:min-h-0 has-[[data-home]]:py-4">{children}</div>
          <SiteFooter />
          <BottomTabs member={open} passoutYear={viewer?.profile?.passout_year ?? null} />
        </AppProviders>
      </body>
    </html>
  );
}
