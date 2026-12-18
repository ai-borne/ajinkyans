import type { Metadata } from "next";
import { ServiceWorkerRegister } from "@/components/service-worker";
import { siteMetadata } from "@/lib/site-metadata";
import "./globals.css";

export const metadata: Metadata = siteMetadata;

// The page's outermost frame and nothing more: no providers, no sign-in lookup, no member header. Each group of pages
// adds what it needs in its own layout: (public), (member) and glance. The only script every page loads is the tiny
// one that registers the service worker.
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
