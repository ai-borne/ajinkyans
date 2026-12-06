import type { Metadata } from "next";
import { AppProviders } from "@/components/providers";
import { ServiceWorkerRegister } from "@/components/service-worker";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { configured, workerEnv } from "@/lib/env";
import { createSupabaseServer } from "@/lib/http";
import { getViewer } from "@/lib/viewer";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Ajinkyans", template: "%s · Ajinkyans" },
  description: "A private alumni archive of Sainik School Satara. Photographs stay off search engines.",
  metadataBase: new URL("https://ajinkyans.com"),
  openGraph: {
    title: "Ajinkyans",
    description: "A private alumni archive of Sainik School Satara.",
    url: "https://ajinkyans.com",
    siteName: "Ajinkyans",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  manifest: "/manifest.webmanifest",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const env = workerEnv();
  const viewer = await getViewer();
  let unread = 0;
  if (viewer.profile?.status === "vouched" && viewer.userId) {
    const supabase = await createSupabaseServer();
    const { count } = await supabase!
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", viewer.userId)
      .is("read_at", null);
    unread = count ?? 0;
  }
  const ready = configured(env);
  return (
    <html lang="en">
      <body>
        <AppProviders url={ready ? env.SUPABASE_URL : ""} anonKey={ready ? env.SUPABASE_ANON_KEY : ""}>
          <ServiceWorkerRegister />
          <SiteHeader profile={viewer.profile} unread={unread} />
          <div className="mx-auto min-h-[70vh] max-w-6xl px-4 py-8">{children}</div>
          <SiteFooter />
        </AppProviders>
      </body>
    </html>
  );
}
