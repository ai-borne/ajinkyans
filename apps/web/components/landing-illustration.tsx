import { useId } from "react";
import { copy } from "@/content/copy";

// Phase 0's original drawing of Ajinkyatara fort on its hill (docs/landing-photos/choices.md), made for this project:
// it copies no photograph and no school insignia, so it is own work and needs no credit. It is inlined so every colour
// is a role token from app/globals.css and the drawing follows light and dark. Its words come from content/copy, and it
// holds plain shapes only (components/landing-illustration.test.tsx). Drawn on the landing page alone.
// The view is close on the fort. It fills the room it is given from the top down: low above the words on a phone, with less
// of the hill, and taller beside them on a laptop.
const CRENELLATIONS =
  "M512 196 h12 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 h14 v-10 h14 v10 H888 v6 H512Z";

export function LandingIllustration() {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  return (
    <svg
      viewBox="300 64 760 416"
      preserveAspectRatio="xMidYMin slice"
      role="img"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="block aspect-[8/3] w-full lg:aspect-[11/6]"
    >
      <title id={titleId}>{copy.home.art.title}</title>
      <desc id={descriptionId}>{copy.home.art.description}</desc>
      <rect width="1200" height="480" className="fill-surface" />
      <circle cx="930" cy="190" r="64" opacity="0.85" className="fill-brass" />
      <path d="M0 330 C140 270 260 250 380 276 C470 296 520 300 600 296 L600 480 L0 480Z" className="fill-surface-sunken" />
      <path d="M600 296 C720 290 840 260 980 268 C1090 274 1150 296 1200 320 L1200 480 L600 480Z" className="fill-surface-sunken" />
      <path d="M150 480 L330 330 C380 290 440 250 520 232 L880 232 C960 250 1030 296 1090 340 L1200 480Z" className="fill-text-muted" />
      <path d="M0 480 C120 430 250 410 380 420 C520 432 640 440 780 424 C940 406 1070 416 1200 450 L1200 480Z" className="fill-border-subtle" />
      {/* The fort wall along the crest with its crenellated top, then the three bastions and their caps. */}
      <g className="fill-text">
        <path d="M512 236 L512 196 L888 196 L888 236Z" />
        <path d={CRENELLATIONS} />
        <path d="M488 236 L488 172 L538 172 L538 236Z" />
        <path d="M676 236 L676 160 L724 160 L724 236Z" />
        <path d="M862 236 L862 172 L912 172 L912 236Z" />
        <path d="M484 172 h58 l-6 -14 h-46Z M672 160 h56 l-6 -14 h-44Z M858 172 h58 l-6 -14 h-46Z" />
      </g>
      {/* The gateway arch, cut out of the wall in the page colour, and the flag on the central bastion. */}
      <path d="M628 236 L628 208 A22 22 0 0 1 672 208 L672 236Z" className="fill-surface" />
      <rect x="698" y="104" width="4" height="44" className="fill-text" />
      <path d="M702 106 L744 118 L702 132Z" className="fill-action" />
    </svg>
  );
}
