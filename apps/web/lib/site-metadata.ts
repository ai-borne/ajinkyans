import type { Metadata, Viewport } from "next";
import { copy } from "@/content/copy";
// The page colour of each theme, copied from the surface role in app/globals.css (a test checks they still match).
// A data file, like manifest.webmanifest, because the browser bar needs the plain value before any CSS has loaded.
import barColours from "./browser-bar-colours.json" with { type: "json" };

// Everything a link preview, a browser tab and the install prompt need to know about the site. One object for every
// visitor: the words come from content/copy, and nothing here reads a member, a request or the database.
export const SITE_ORIGIN = "https://ajinkyans.com";
export const SOCIAL_IMAGE = { path: "/og.png", width: 1200, height: 630 } as const;

// The picture's entry for a preview card (Open Graph). Pages with their own card, like a batch's, use this too.
export const socialImageTag = { url: SOCIAL_IMAGE.path, width: SOCIAL_IMAGE.width, height: SOCIAL_IMAGE.height, alt: copy.meta.imageAlt } as const;

export const siteMetadata: Metadata = {
  title: { default: copy.meta.title, template: `%s · ${copy.meta.title}` },
  description: copy.meta.description,
  metadataBase: new URL(SITE_ORIGIN),
  openGraph: {
    type: "website",
    title: copy.meta.title,
    description: copy.meta.social,
    url: SITE_ORIGIN,
    siteName: copy.brand,
    images: [socialImageTag],
  },
  twitter: {
    card: "summary_large_image",
    title: copy.meta.title,
    description: copy.meta.social,
    images: [SOCIAL_IMAGE.path],
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/apple-touch-icon.png",
  },
};

// The whole screen, edge to edge, so the app pads itself for the notch and the home indicator (env(safe-area-inset-*)).
// Zoom is never locked. The phone's own bar takes the page colour of whichever theme is showing.
export const siteViewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: barColours.light },
    { media: "(prefers-color-scheme: dark)", color: barColours.dark },
  ],
};
