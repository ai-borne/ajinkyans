import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@/components/service-worker";
import { APP_RELEASE } from "@/lib/app-release";
import { siteMetadata, siteViewport } from "@/lib/site-metadata";
import { themeInitScript } from "@/lib/theme-script";
import "./globals.css";

export const metadata: Metadata = siteMetadata;
export const viewport: Viewport = siteViewport;

// The page's outermost frame and nothing more: no providers, no sign-in lookup, no member header. Each group of pages
// adds what it needs in its own layout: (home), (public), (member) and shared. Two small scripts run everywhere. The first sits
// in the head and puts a saved Light or Dark choice on the html element before the first paint (lib/theme-script.ts,
// a fixed piece of text). The second registers the service worker. The html element suppresses the hydration warning
// because the first script adds data-theme before React starts. data-release is the version an error report names (lib/diagnostics-web.ts).
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-release={APP_RELEASE} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body suppressHydrationWarning>
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
