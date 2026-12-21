// The one list of pictures on the public landing page, with where each came from and its licence (plan Phase 13).
// Phase 0's choice (docs/landing-photos/choices.md): the original Ajinkyatara fort illustration alone, drawn for this
// project and inlined in the page so its colours are the theme's role tokens. Its title and description are in
// content/copy/home.ts. No Commons photograph was picked, so nothing needs a credit and public/landing/ holds nothing.
// lib/landing-photos.test.ts checks every entry against the licence rules and against the folder.

export const LANDING_LICENCES = ["own", "CC0", "Public Domain", "CC BY", "CC BY-SA"] as const;
export type LandingLicence = (typeof LANDING_LICENCES)[number];

export type LandingImage =
  // Drawn as inline SVG by a component (the file named), so it has no file in public/landing/ and no metadata to strip.
  | { readonly kind: "illustration"; readonly file: string; readonly licence: "own" }
  // A photograph in public/landing/. Someone else's needs its author, Commons page, licence link and credit line.
  | {
      readonly kind: "photo";
      readonly file: string;
      readonly licence: LandingLicence;
      readonly author: string;
      readonly source: string;
      readonly licenceLink: string;
      readonly credit: string;
      readonly alt: string;
    };

export const LANDING_IMAGES: readonly LandingImage[] = [
  { kind: "illustration", file: "components/landing-illustration.tsx", licence: "own" },
];
