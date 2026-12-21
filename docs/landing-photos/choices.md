# Landing page choice (Phase 0)

Recorded 19 December 2026, from Sunil's instruction in the Phase 0 session: "go with svg pics".

| Item | Choice |
| --- | --- |
| Landing hero | The original Ajinkyatara fort illustration, now `apps/web/components/landing-illustration.tsx` (Phase 13 moved the Phase 0 file there, so the drawing has one source) |
| Source | Drawn for this project; copies no photograph and no school insignia |
| Licence | Own work, no credit needed |
| Credit line | None |
| Approved looks | `ajinkyatara-illustration-light.png` and `ajinkyatara-illustration-dark.png` (the Phase 0 SVG rendered identically to both, checked pixel for pixel; Phase 13 kept every shape and colour role) |
| Where it is used | The landing hero only. Not on sign-in or empty screens; Phase 13 inlines it in the landing page, with no shared component |
| Commons photographs | None picked. The options stay in `options.md` if Sunil changes his mind |
| Sunil's own school photos | None received. Phase 0 is closed without them. If he sends any later, that is a small separate follow-up and each photo needs his consent note (plan, Phase 0 step 4) |

## For Phase 13

- The SVG is inlined in the page, not put in `public/landing/`, because its colours are the app's role tokens and must resolve from `globals.css` (this also gives dark mode for free).
- It is not a photograph, so it has no entry in `content/landing-photos.ts` unless Phase 13's test list is extended to cover it. Phase 13 decides how, and its licence test must then allow "own" for an SVG.
- Its title and description (`<title>`, `<desc>`) are English text inside the SVG. Phase 13 moves them into `content/copy` so no string is hardcoded.
- The landing page uses the drawing alone: no photograph credit or share-alike duty applies on it.
- Keep the "not affiliated with the school" wording on the landing page.

## What Phase 13 did (21 December 2026)

- The drawing is inlined by `components/landing-illustration.tsx`, drawn by the landing page alone. Its colours are Tailwind fill classes on the same role tokens, and its title and description are `copy.home.art`.
- `content/landing-photos.ts` lists it as `{ kind: "illustration", licence: "own" }`. The licence test allows "own" for it; in place of an EXIF check, its screen test allows only plain shapes, so it can carry no metadata, link, script or embedded picture.
- `public/landing/` holds nothing. A photograph added later needs a `photo` entry there, a reuse licence, a credit if it is not Sunil's own, and no metadata (enforced by `lib/landing-photos.test.ts`).
- The "not affiliated" sentence stays in the footer of every public page, the landing page included (`app/(public)/home.test.tsx`).
