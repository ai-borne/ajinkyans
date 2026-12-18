import type { Metadata } from "next";
import { copy } from "@/content/copy";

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
