# Ajinkyans "modern social app" redesign: phase plan

2026-12-19 · written from `main` at `1eb4e01` (Phase 8, dark mode and Inter, merged as PR #30). Plan only: no app code, no Supabase change, nothing deployed. Updated the same day with Sunil's answers (listed near the end).

## How this plan works

The redesign runs as 18 phases (0 to 17). Each phase is one fresh coding session, one branch (`feature/social-pN-<name>`) and one pull request. A phase ends with a green build, every test passing and the phase summary (template at the end) before the next one starts. Merging is Sunil's tap.

### Rules every phase follows

These come from CLAUDE.md. They are written once here; each phase below lists only what is special to it.

- **Test first (TDD).** Write the named tests, watch them fail, then write the code until they pass. Unit tests check one small piece. Integration tests check pieces working together (database rules on PGlite, an API route with fake Supabase and R2, a screen with its view-model).
- **Where tests live.** `*.test.ts` in `content/`, `lib/` and `view-models/` run on `node:test` (`pnpm --filter web test:unit`). `*.test.tsx` run on Vitest with jsdom (`pnpm --filter web test:screens`): screen tests sit next to the component, take their words from `content/copy`, drive the screen with `user-event` and run `screen-test/axe.ts`; hook tests sit in `view-models/` and use `renderHook`, without `axe`. Database tests are `packages/core/src/*.integration.test.ts` on PGlite.
- **MVVM.** Logic lives in `view-models/`, `lib/` and `packages/core`. Components only draw what they are given.
- **SOLID, DRY, SSOT.** One job per file, no copied logic, every fact (a sentence, a colour, a size, a limit, a path) in exactly one place.
- **300-line limit.** No source file over 300 lines. A file kept longer for SRP opens with `/* eslint-disable max-lines -- SRP: <why> */` in its first 10 lines. Files already near the limit are split before they grow (named in the phases that touch them). New files are `git add`-ed before the last `pnpm test`, because the size test reads tracked files only.
- **No hardcoded strings or colours.** Sentences go in `content/copy/<screen>.ts`; colours, sizes and spacing are tokens in `app/globals.css`, and every new text or control colour pair is added to `content/colour-pairs.ts` so the light and dark contrast tests check it. The colour guard (`lib/colour-guard.test.ts`) and the loose-text guard (`content/views.test.ts`) must stay green.
- **Security in every change.** Each phase lists its own checks. Every phase also runs `pnpm audit --audit-level=moderate` and reviews its diff for leaks of private data, photographs or secrets. The repository is public: details of any weakness that is not yet fixed go to Sunil in chat, never into a commit, PR or this folder.
- **Dark mode and Inter stay.** Every new surface uses the existing role tokens, so it works in both themes; no new font.
- **No new dependency without Sunil's yes.** Phases 1 to 16 need none (sheets are built on the native `<dialog>` element, icons come from `lucide-react`, already installed, and Apple sign-in is built into Supabase). Phase 17 adds Capacitor, which is Sunil's decision.
- **Fresh session per phase.** Never reuse a session across phases.

### How database changes work

Phases 4, 5, 6, 8, 10, 12 and 14 are database phases (Phase 16 becomes one only if Apple's token has to be stored). Each one holds exactly one migration and the smallest app change that must ship with it, so it can be applied, checked and rolled back on its own.

Every database phase ships four files and one test:

1. `supabase/migrations/<stamp>_<name>.sql`: the change, safe to run twice, with a header that says what it changes, what it does not touch, and the apply order.
2. `supabase/rollbacks/<stamp>_<name>.down.sql`: the undo. That folder is not a migrations folder, so the CLI never runs it.
3. `supabase/checks/<stamp>_<name>.pre.sql`: read-only checks to run before applying. Rows with `ok` must all be true; rows marked KEEP (row counts, rule fingerprints) are kept to compare afterwards.
4. `supabase/checks/<stamp>_<name>.post.sql`: read-only checks after applying, including the same KEEP rows.
5. `packages/core/src/<name>.integration.test.ts`: on PGlite, applies every earlier migration, then this one, checks the new rules for each kind of member (signed out, pending, vouched member, uploader, admin, and from Phase 4 on a former batch captain, who must have exactly a vouched member's rights), then runs the rollback and checks the old behaviour is back.

Supabase grants every new table, function and sequence in `public` to `anon`, `authenticated` and `service_role` by default, so a migration that wants fewer rights starts with `revoke all … from …` for each of those roles, then grants back exactly what it means. Every PGlite test database starts the same way (`packages/core/src/supabase-defaults.ts`, added after Phase 11 missed this on `archive_glance`), so a missing revoke fails in CI.

New `security definer` functions use `set search_path = ''`, name every table with its schema, revoke from `public` and `anon` and grant only to the roles that need them. `packages/core/src/definer-search-path-guard.integration.test.ts` must cover each new one. Types go in `packages/core/src/database.ts` and `packages/core/src/database-functions.ts`.

**Applying is Sunil's step, by hand, only on his yes:** run the pre-check in the Supabase SQL editor, apply the migration, run the post-check, compare the KEEP rows. The session never runs SQL against the live database and never reads `.dev.vars`. A phase whose app code needs the new database is merged only after Sunil has applied it. To undo: roll the app back first, then run the rollback file.

### The live database today

Every migration in `supabase/migrations/` is applied live, including `20261218200000_captain_review.sql`, `20261218220000_remove_photo.sql` (PR #26) and `20261218230000_harden_definer_search_path.sql` (PR #27), whose post-checks Sunil has run (his answer of 19 December 2026). Each database phase's pre-check starts from that state.

### Exit checks for every phase

A phase is done only when all of these pass on its branch, and again on `main` after merging:

- `pnpm lint`
- `pnpm typecheck`
- `pnpm test` (100% passing, nothing skipped)
- `pnpm --filter web build`
- `pnpm --filter web test:budget`
- `pnpm --filter web test:e2e`
- `pnpm audit --audit-level=moderate`
- GitHub CI green on the PR
- The phase summary is written and every piece of tech debt in it is already fixed

## What the code shows today

| Area | What `main` does now | Where |
| --- | --- | --- |
| Tabs | Four phone tabs: Archive, Add, Batch, Me. Wider screens use the header button and a `<details>` menu. | `lib/member-nav.ts`, `components/bottom-tabs.tsx`, `components/site-menu.tsx` |
| Header | Brand name, an Add button and a Menu with Directory, Notices (n), Profile, Review, Captains and Sign out. No avatar, no bell. | `components/site-header.tsx`, `components/header-bar.tsx` |
| Me | The profile form and the theme picker. No photographs. | `app/(member)/me/page.tsx` |
| Upload | Its own page; Turnstile, queue, progress, "Tell your batch". | `app/(member)/upload/page.tsx`, `components/upload-form.tsx`, `view-models/use-upload.ts` |
| Grid | Justified rows of real shapes, grouped by capture year, captions under tiles on the family page. | `lib/gallery-layout.ts`, `components/photograph-gallery.tsx`, `components/archive-tile.tsx` |
| Viewer | Full-screen dark viewer, swipe, pinch, back closes it; caption lines (raw `2026-06-21` dates) under the picture. | `components/archive-lightbox.tsx`, `view-models/use-lightbox.ts`, `view-models/photograph-caption.ts` |
| Photo page | Details as plain lines, the tag form and the remove button. | `app/(member)/photo/[id]/page.tsx`, `lib/photo-page.ts` |
| Family link | One link for the whole archive (`archive_glance`), copy and replace buttons on the archive page itself. No "shared by" line. | `components/family-link.tsx`, `lib/glance-store.ts`, `app/glance/page.tsx`, `app/g/[token]/route.ts` |
| Held photos | Visible to the uploader, admins **and the captains of the photo's batch** (`can_read_photo`, `held_photos`). Captain release is behind the `captain_review` flag. | `supabase/migrations/20261209120000_moderation.sql`, `20261218200000_captain_review.sql` |
| Batch captains | One captain per pass-out year (`batch_captains`, `profiles.role = 'captain'`), appointed by admins on `/admin` through `appoint_captain`. Captains see held photos of their batch, release them while `captain_review` is on, and remove clear photos of their batch (`can_moderate_photo`, `remove_photo`). | `supabase/migrations/20261206120000_schema.sql`, `20261218220000_remove_photo.sql`, `app/(member)/admin/page.tsx`, `app/api/v1/captains/route.ts` |
| Feed order | By when the photo was taken (`search_photos`, capture-date cursor), grouped under year headings. | `supabase/migrations/20261209120000_moderation.sql`, `packages/core/src/queries.ts` |
| Likes, reports, blocks | None. | — |
| Landing | Words and a sign-in button (Google through Supabase, behind Turnstile). No photographs, no numbers. | `app/(public)/page.tsx`, `lib/home-screen.ts`, `view-models/use-login.ts` |
| Safe areas | Only the tab bar pads for the home indicator; the viewport does not set `viewport-fit=cover`. | `components/bottom-tabs.tsx`, `lib/site-metadata.ts` |
| Mobile | `README.md` says `apps/mobile` is reserved for Expo and "Do not add a WebView wrapper". Sunil's decision 10 (Capacitor) replaces that; Phase 17 changes the README. | `README.md` |

Files already close to 300 lines that phases below will touch, and so must split first: `components/photograph-gallery.test.tsx` (295), `lib/member-nav.test.ts` (259), `components/archive-browser.test.tsx` (257), `lib/upload-selection.test.ts` (258).

## Phase order at a glance

| # | Phase | Database | Depends on |
| --- | --- | --- | --- |
| 0 | Landing photo options for Sunil (research, docs only) | none | — |
| 1 | App shell: four tabs, header with avatar and bell, bottom sheets, safe areas, upload moves to Me | none | — |
| 2 | Edge-to-edge square grid; details move into the viewer | none | 1 |
| 3 | Share sheet for what exists today | none | 1 |
| 4 | Remove the batch captain role: admins alone review, release and remove | **yes** | 1 |
| 5 | Feed order: newest posted first | **yes** | 2, 4 |
| 6 | Likes: table, counts and like notices | **yes** | 5 |
| 7 | Likes on screen, the action row and like notices in the bell | none | 6 applied, 3 |
| 8 | Reports, auto-hold after 3 reports, and blocks | **yes** | 6, 5 deployed |
| 9 | Report, block and the admins' review queue on screen | none | 8 applied, 7 |
| 10 | Share links for one photograph or one album | **yes** | 8 |
| 11 | Family view and the share sheet's family links | none | 10 applied, 3 |
| 12 | Public counts for the landing page | **yes** | — |
| 13 | Landing page: photographs, real counts, Google sign-in | none | 0 chosen, 12 applied |
| 14 | Account deletion: database | **yes** | 4, 6, 8, 10 |
| 15 | Account deletion in Settings | none | 14 applied |
| 16 | Sign in with Apple (**deferred** until the web app stabilises, 21 December 2026) | none (unless its token must be stored) | 13, 15 |
| 17 | Capacitor readiness (iPhone and Android, released together) (**deferred** until the web app stabilises, 21 December 2026) | none | 1 to 16 |

UI phases come first where they need no database (1 to 3), so the app feels new early. The captain role goes next (Phase 4), so every later phase is written for admins only. Each database phase sits right before the screen phase that uses it. Reports, blocks, account deletion and Sign in with Apple all land before Capacitor, because the App Store requires them.

**Deferred (21 December 2026).** Phases 16 and 17 wait until the whole web app has stabilised; see "Sunil's answers (21 December 2026)" below. Their plans stay as written so they can be picked up unchanged, after a fresh check of Apple's, Google's and Supabase's current documents. Until then the website is the only app, Google is the only sign-in, and no Capacitor dependency is added.

## Phase 0: Landing photo options (research, no app code)

**Goal:** give Sunil a short list of school and fort photographs he may legally use on the public landing page, beside his own, and record his choice. Sunil's decision 6.

**Branch:** `feature/social-p0-landing-photo-options`. Docs only.

Steps:

1. Search Wikimedia Commons (the Commons API's `imageinfo` with `extmetadata`, read-only) for Sainik School Satara and Ajinkyatara fort. Keep only files whose licence is CC0, Public Domain, CC BY or CC BY-SA (any version). Drop anything marked NC, ND, "fair use", "all rights reserved", or with no licence. No other website is used as a source, and nothing is copied from a site that does not state a reuse licence.
2. For each candidate, record: Commons file page, author, licence name, licence link, original size, the exact credit line the licence asks for, and whether it shows identifiable people.
3. Present the options to Sunil as a private review page (thumbnails, licence and credit under each) and in `docs/landing-photos/options.md`. He picks, or picks none.
4. Sunil's own school photos: he sends the ones he wants. For each, he confirms he took it or has the right to publish it, and that recognisable people in it are fine with a public page. Group shots, buildings and parades without close faces are recommended, because the landing page is public and indexable.
5. Record the choice in `docs/landing-photos/choices.md` (file, source, licence, credit line). No image goes into `public/` in this phase; Phase 13 does that.

**Tests to write first:** none run in this phase (no code). Phase 13's tests enforce the licence rules on whatever is chosen.

**String and colour resources:** none.

**Security checks:** only read-only public API calls; nothing about members leaves the machine. Sunil's own photos are not committed in this phase.

**Database change:** none.

**Extra exit checks:** Sunil has said which photos he wants, in his words, recorded in `choices.md`.

Ends with the Phase 0 summary (template at the end).

## Phase 1: App shell (tabs, header, sheets, safe areas, upload in Me)

**Goal:** the app looks and moves like a modern social app. Four tabs (Feed, Batch, Me, Settings), a header with the member's avatar and a notifications bell, a floating Add button on Feed that opens upload in Me, bottom sheets instead of pop-ups, large touch targets, and safe areas ready for the Capacitor app. Sunil's decisions 4 and 5 (no stories row).

**Branch:** `feature/social-p1-app-shell`.

Files to touch

- Split first: `lib/member-nav.test.ts` into `lib/member-nav.test.ts` (menu items) and `lib/member-tabs.test.ts` (tabs).
- `lib/member-nav.ts`: `memberTabs` returns Feed (`/archive`, kept so no link breaks), Batch (`/batch/<year>`), Me (`/me`), Settings (`/settings`). The Add tab goes. Batch is current on any `/batch/…` path. `memberNav` (the Menu) is replaced by `settingsSections` (new, `lib/settings-sections.ts`): Profile, Appearance, Account, and for those allowed, Directory (only while vouching is on), Review and Captains (admins; Review also for captains while captain review is on). Phase 4 removes the Captains section and the captain part of Review.
- `components/bottom-tabs.tsx`: new icons and labels; same 44 px minimum and `aria-current`. On wide screens the same four items render in the header (one list, `memberTabs`, for both).
- `components/app-header.tsx` (new, replaces the member half of `components/site-header.tsx`): brand, bell with unread count linking to `/notifications`, avatar linking to `/settings`. `components/site-menu.tsx` is deleted (its sign-out button moves to `components/sign-out-button.tsx`). `components/header-bar.tsx` stays shared with the public header.
- `lib/avatar.ts` (new): initials from the username and a stable placeholder tone from the member id. No photo, no Google picture (that would load an outside image and tell Google who is looking).
- `components/ui/sheet.tsx` (new) and `view-models/use-sheet.ts` (new): one bottom sheet built on `<dialog>`: slides up on phones, centred on wide screens, scrim, drag handle, Escape and the back button close it (same history approach as `view-models/use-viewer-dialog.ts`), focus trapped and returned. Every later pop-up uses it.
- `components/upload-fab.tsx` (new): the floating Add button on Feed only, above the tab bar and the safe area, linking to `/me?add=1` (with `&batch=<year>` when the Feed is filtered to a batch).
- `app/(member)/me/page.tsx`: Me becomes the member's own photographs, newest first, held ones included and marked, with the upload form opening in a sheet when `?add=1` is present or the Add button in Me's header is tapped. The profile form and theme picker move out.
- `packages/core/src/my-photos.ts` (new) and `view-models/use-my-photos.ts` (new): reads `photos` where `uploader_id` is the member, through the member's own session, so the existing row rules decide (they already let an uploader see their held photos). No database change.
- `app/(member)/settings/page.tsx` (new): `ProfileForm`, `ThemePicker`, the Account section (sign out) and the role-based sections. `app/(member)/upload/page.tsx` becomes a redirect to `/me?add=1`, keeping a valid `batch` (`lib/upload-entry.ts`, new, pure).
- `app/(member)/layout.tsx` and `components/page-shell.tsx`: new header, tabs, FAB slot, bottom padding from the tab height token plus `env(safe-area-inset-bottom)`.
- `lib/site-metadata.ts`: export `viewport` with `viewportFit: "cover"` and the theme colours from tokens. `app/globals.css`: tokens for the sheet scrim, sheet surface, FAB, badge, avatar tones and a `--spacing-touch` of 44 px.
- `lib/private-paths.ts`: add `/settings`.

Tests to write first

- `lib/member-tabs.test.ts` (unit): exactly Feed, Batch, Me, Settings in that order for members; none for non-members; Batch left out when the pass-out year is invalid; `/batch/1998` marks Batch current; review and admin links never appear as tabs.
- `lib/settings-sections.test.ts` (unit): sections per role and vouching setting; Directory only when vouching is on; Captains only for admins; Sign out always last.
- `lib/avatar.test.ts` (unit): "Ravi Patil" gives "RP", one word gives one letter, empty gives a fallback from copy; the tone is stable for an id and always one of the placeholder tokens; no email is ever read.
- `lib/upload-entry.test.ts` (unit): `/upload?batch=1998` goes to `/me?add=1&batch=1998`; a bad batch is dropped; nothing else in the query is carried over.
- `packages/core/src/my-photos.test.ts` (unit, core Vitest): the query filters by the member's id, orders by `created_at` descending, pages by the existing cursor, and selects only the columns the grid needs.
- `view-models/use-my-photos.test.tsx` (hook): loads, pages, marks held photographs, and returns nothing without a session.
- `view-models/use-sheet.test.tsx` (hook): open and close, Escape, back button closes once, focus goes back to the opener.
- `components/ui/sheet.test.tsx` (screen): `role="dialog"`, `aria-modal`, labelled by its title, focus stays inside, scrim tap closes, axe passes.
- `components/bottom-tabs.test.tsx` (screen, extend): four tabs, each at least 44 px, current tab announced, axe passes.
- `components/app-header.test.tsx` (screen): bell's name includes the unread count ("Notifications, 3 unread" from copy), avatar link named from copy, axe passes.
- `components/upload-fab.test.tsx` (screen): shown on Feed only, named from copy, links to `/me?add=1`, sits above the tab bar, axe passes.
- `lib/metadata.test.ts` (extend): `viewport-fit=cover`; theme colours match tokens.
- `content/theme-contrast.test.ts` (extend through `content/colour-pairs.ts`): badge text on badge, FAB icon on FAB, sheet text on sheet surface, in light and dark.
- `lib/private-paths.test.ts` (extend): `/settings` is private and not cached.

String and colour resources: new `content/copy/settings.ts` and `content/copy/feed.ts`; tab names, bell and avatar labels, FAB label in `content/copy/nav.ts`; Me's title and empty state in `content/copy/profile.ts`. New colours only as role tokens in `app/globals.css`, each pair listed in `content/colour-pairs.ts`.

Security checks

- Me's query runs with the member's own session, so it can never show more than the row rules allow; a test with a fake client proves the screen draws only what it is given.
- Tabs and Settings sections only hide links: `/review`, `/admin` and `/directory` keep their own server checks (`lib/member-route.ts`), and existing route tests stay green.
- The avatar uses no outside image and no email.
- The upload redirect keeps only a validated batch year (no open redirect, nothing else passed through).
- Sheets store nothing in history except a marker that a sheet is open.

**Database change:** none.

**Extra exit checks:** on a phone-sized window Sunil can reach all four tabs with one thumb, the FAB opens upload in Me, the bell shows the unread count, and nothing sits under the iPhone home indicator. One test photo uploaded is listed for removal.

Ends with the Phase 1 summary.

## Phase 2: Square grid and details in the viewer

**Goal:** an edge-to-edge grid of equal squares with thin gaps (Feed, Batch, Me, family view), and the photo details (dates like "21 Jun 1998", batch, house, occasion, tags, uploader) move out of the grid into the viewer's details sheet.

**Branch:** `feature/social-p2-square-grid`.

Files to touch

- Split first: `components/photograph-gallery.test.tsx` into `photograph-gallery.test.tsx` (grid) and `photograph-gallery-viewer.test.tsx` (viewer); `components/archive-browser.test.tsx` into browse and filter files.
- `lib/square-grid.ts` (new, pure): columns by width (3 on phones, more on wider screens; the breakpoints and the gap are tokens or constants in one place), square side, rows. Replaces `lib/gallery-layout.ts` and its test, which are deleted with `view-models/use-gallery-layout.ts` (no dead code left).
- `components/photograph-gallery.tsx`, `components/archive-tile.tsx`: full-bleed squares, `object-cover` thumbnail, no caption under tiles, held badge stays (icon plus words for screen readers). Year headings go: Phase 5 orders the Feed and Batch by when photos were posted, where capture-year headings would no longer fit. `components/archive-caption.tsx` is no longer used on tiles.
- `lib/photo-dates.ts` (new): formats `capture_on` as day, short month, year ("21 Jun 1998") with month names from `content/copy/dates.ts`, so every browser shows the same text (no "Sept" from a newer browser). Year only gives "1998"; nothing gives "Undated". No time-zone shift: the date string is read as a calendar date.
- `view-models/photo-details.ts` (new): one list of detail rows from a photograph (date, batch, house, occasion and note, tagged names, uploaded by), held notice first. Used by the viewer and by `/photo/[id]` (DRY). Replaces the caption lines in `view-models/photograph-caption.ts`, which keeps only `photoAlt`.
- `components/photo-details-sheet.tsx` (new) on the Phase 1 sheet; `components/archive-lightbox.tsx` gets a Details button and loses the caption block.
- `app/(member)/photo/[id]/page.tsx`: same details component; tag form and remove button move into the details sheet's actions.
- Filters (decade, house, occasion, school number) move into a Filter sheet from Feed's header (`components/archive-filters.tsx` inside the sheet). The "Your batch / All years" switch goes: Feed is all years, Batch is the member's batch.

Tests to write first

- `lib/square-grid.test.ts` (unit): column counts at each breakpoint; squares fill the width exactly with the gap; zero width gives no rows; one photo; last row left-aligned.
- `lib/photo-dates.test.ts` (unit): every month formats with the copy's short name; "1998-06-21" gives "21 Jun 1998" when the test runs with the clock set to Los Angeles and to Kolkata; year only; none; a malformed string gives "Undated".
- `view-models/photo-details.test.ts` (unit): rows in order; empty rows dropped; held notice first; tags sorted; uploader line uses the anonymous wording when the name is missing.
- `components/archive-tile.test.tsx` (screen, extend): square box, `object-cover`, lazy loading and size kept, no caption, held badge announced, axe passes.
- `components/photo-details-sheet.test.tsx` (screen): opens from the viewer, shows the formatted date and tags, closes with back, axe passes.
- `components/archive-lightbox.test.tsx` (screen, extend): Details button named from copy; no raw ISO date anywhere in the viewer.
- `components/archive-browser-filters.test.tsx` (screen): the Filter sheet applies and clears filters; the active filter count shows on the button.

String and colour resources: `content/copy/dates.ts` (month short names, "Undated"), details labels in `content/copy/photo.ts`, filter sheet words in `content/copy/archive.ts`. The grid gap and the tile background are tokens.

Security checks

- Tiles still load only the `thumb` copy through `/api/v1/photos/[id]/image/[variant]`; the details sheet asks for nothing new from the server.
- The family view's grid shows no uploader school number (it never did on tiles; check it stays that way in the details sheet for the family view: names only, no school numbers).

**Database change:** none.

**Extra exit checks:** the speed budget's tile size still passes; scrolling a long Feed on a phone-sized window shows no jumps.

Ends with the Phase 2 summary.

## Phase 3: Share sheet (with what exists today)

**Goal:** one Share button on every screen (viewer, Feed, Batch, Me) opens one Share sheet. The family-link buttons leave the archive page and live in that sheet. Per-photo and per-album family links arrive in Phase 11; this phase moves what exists.

**Branch:** `feature/social-p3-share-sheet`.

Files to touch

- `lib/share-targets.ts` (new, pure): for a context (one photograph, a batch, my photographs, the archive) and the member's role, the list of options. Today: "Copy link for members" (the members-only page: `/photo/<id>`, `/batch/<year>` or `/archive`), "Share family link" (the existing whole-archive link), "Tell your batch on WhatsApp" (batch context, through `lib/whatsapp-share.ts`).
- `lib/native-share.ts` (new): one small interface (`share`, `copy`) with the web version (Web Share API, then clipboard). Phase 17 adds the Capacitor version behind the same interface.
- `view-models/use-share-sheet.ts` (new): runs an option, treats "share cancelled" as no error, falls back to showing the link when copying is blocked. Absorbs `view-models/use-family-link.ts` (deleted).
- `components/share-sheet.tsx` (new) on the Phase 1 sheet; `components/family-link.tsx` is deleted. Replacing the family link (admins) moves to Settings, Admin section.
- Share buttons in `components/archive-lightbox.tsx`, Feed and Batch headers, and Me.

Tests to write first

- `lib/share-targets.test.ts` (unit): options per context and role; batch WhatsApp only for a valid year; replacing the family link is never in the sheet.
- `lib/native-share.test.ts` (unit, fake `navigator`): uses Web Share when present, else the clipboard; cancelling returns "cancelled", not an error; only `https:` or the site's own origin is ever shared.
- `view-models/use-share-sheet.test.tsx` (hook): busy state, messages from copy, the family link fetched once per open.
- `components/share-sheet.test.tsx` (screen): every option at least 44 px, named from copy, axe passes.
- `lib/whatsapp-share.test.ts` (extend): unchanged rules (no photo ids, no school numbers in the text).

String and colour resources: `content/copy/share.ts` gains the sheet title and option names; `content/copy/glance.ts` keeps the family-link messages.

Security checks

- Members-only links stay members-only (the pages check sign-in). The family link is still the existing token, made and checked by the existing routes.
- Shared text holds no school number, no image address and no signed link.
- Replacing the family link stays admin-only on the server (`app/api/v1/glance/rotate/route.ts` unchanged).

**Database change:** none.

**Extra exit checks:** on a phone, Share from the viewer opens the system share sheet; on a desktop it copies.

Ends with the Phase 3 summary.

## Phase 4: Remove the batch captain role (database)

**Goal:** Sunil's answer 1: "Lets remove the role of captains. Let admin only handle it." The batch captain role goes entirely, from the database, the app, the navigation, the words and the tests. Admins alone see held photos (beside each photo's uploader), release them and remove photographs. Nobody gains a power, every former captain keeps exactly an ordinary vouched member's rights, and every existing photograph, profile, tag and notice stays as it is.

**Branch:** `feature/social-p4-remove-captains`.

What the role is today (all of it goes)

- Database: `batch_captains` (one captain per pass-out year), `profiles.role = 'captain'` (the `profile_role` enum), `appoint_captain(uuid, integer)`, the captain clause in `can_read_photo` and `held_photos()` (captains see held photos of their batch), `can_moderate_photo` (captains remove clear photos of their batch, through `remove_photo` and the `photos_moderate` rule), `guard_photo_release` with `captain_review_enabled()` and the `captain_review` row in `app_flags`.
- App: `/admin` (the Captains page: `app/(member)/admin/page.tsx`, `components/admin-panel.tsx`, `view-models/use-admin.ts`, `app/api/v1/captains/route.ts`, `captainsQueryOptions` and `useCaptains` in `packages/core/src/queries.ts`), the Captains menu item, captains on the Review page, `captainYears` in `lib/photo-access.ts` and `lib/photo-page.ts`, `packages/core/src/captain-review.ts`, `readCaptainReview` in `packages/core/src/access.ts`, `lib/captain-review.ts`, `lib/release-held.ts`'s captain path, `content/reviewers.ts`, `captainReview` in `lib/viewer.ts`, `lib/upload-outcome.ts`, `view-models/use-upload-submit.ts`, `components/upload-form.tsx` and `app/(member)/upload/page.tsx`, and every captain sentence in `content/copy/admin.ts`, `nav.ts`, `photo.ts`, `review.ts` and `upload.ts`.

Files to touch

- Migration `supabase/migrations/<stamp>_remove_batch_captains.sql`, one transaction, safe to run twice:
  - It stops, changing nothing, if any profile has the role `captain` without a `batch_captains` row, or the other way round for a non-admin (the same check as the pre-check), so the data is never left half-converted.
  - `can_read_photo` becomes `(p_uploader uuid, p_status moderation_status, p_deleted timestamptz)`: not deleted, caller vouched, and clear, or the caller is the uploader, or the caller is an admin. The policy `photos_select` and `search_photos` are recreated to call the new signature, otherwise unchanged; the old signature is dropped.
  - `held_photos()` lists for admins only. `guard_photo_release` lets only admins set a held photo clear.
  - `can_moderate_photo` is dropped; `remove_photo` and the `photos_moderate` rule's USING part call `public.is_admin()` instead, so only admins remove.
  - `appoint_captain(uuid, integer)`, `captain_review_enabled()` and the `captain_review` row in `app_flags` are dropped.
  - Every profile with the role `captain` becomes `alumnus`, inside the `ajinkyans.privileged` setting the role guard expects. Nothing else on the profile changes.
  - `batch_captains` is renamed `retired_batch_captains`: its select rule is dropped, every grant to `authenticated` is revoked, row security stays forced, and its rows are kept exactly, so the rollback can restore who was captain. Phase 14 drops it.
  - The value `captain` stays in the `profile_role` enum (Postgres cannot remove one enum value without rebuilding the type and every column and function that uses it, which is far riskier than the value itself). A new check `profiles_role_not_captain` (`role <> 'captain'`) stops anyone, the service role included, from ever being made captain again.
- App, in the same PR: everything listed above is deleted, not hidden. `/admin` and its private-path entry go. `lib/member-route.ts` `reviewPath` is admin-only. `lib/settings-sections.ts` loses the Captains section and the captain part of Review. `lib/photo-access.ts` lets only admins remove. One sentence each replaces the two captain-review versions: `copy.photo.waiting` "Only you and the admins can see this photograph until an admin approves it.", `copy.review.lede` "A photograph stays held until an admin allows it.", `copy.upload.addedHeld` and `addedManyHeld` name an admin.
- `packages/core/src/database.ts` and `database-functions.ts`: the removed functions and table go from the types. The generated `profile_role` type still lists `captain` (it mirrors the enum); `packages/core/src/access.ts` gains `isAdmin(role)`, the one place that reads the role, and a former captain's value can only ever mean "not an admin".

Tests to write first

- `packages/core/src/remove-batch-captains.integration.test.ts` (integration, PGlite), seeded with two captains, an admin, an uploader and a member, held and clear photos in the captains' batches:
  - after the migration, a former captain's role is `alumnus`; they cannot see a held photo of their batch through the table, `search_photos` or `held_photos`; cannot release it, by the guard or a direct update; cannot remove a clear photo of their batch through `remove_photo` or a direct update; and still see clear photos, upload and tag like any vouched member;
  - the uploader still sees their own held photo; an admin sees, releases and removes any photo;
  - `appoint_captain` and `captain_review_enabled` no longer exist; setting any role to `captain` is refused; `authenticated` cannot read `retired_batch_captains`;
  - running the migration a second time changes nothing; profile, photo, tag and notice counts are unchanged;
  - the rollback brings back the table, its rule and grants, every former captain's role exactly, the old functions, the flag with its earlier value and the old guard; applying the migration again after the rollback works.
- Tests of the old behaviour are rewritten, not dropped quietly: the captain cases in `moderation.integration.test.ts`, `soft-delete.integration.test.ts`, `upload-idempotency.integration.test.ts`, `definer-scenarios-membership.ts`, `moderation-fixture.ts` and `definer-hardening-shape.integration.test.ts` now check that a former captain has a vouched member's rights and no more. `captain-review.integration.test.ts`, `captain-review.test.ts`, `lib/captain-review.test.ts`, `content/reviewers.test.ts` and `lib/captain-review-boundary.test.ts` are deleted with the code they test. Every rewritten and deleted test is listed in the summary.
- `lib/no-captain-role.test.ts` (unit, guard, replaces the boundary test and the captain block of `lib/cloudflare-config.test.ts`): no file under `apps/web` or `packages/core/src` contains the word "captain", except the generated enum line in `database.ts`, the PGlite integration tests and their fixtures (which prove a former captain has no extra rights), and this guard.
- `lib/member-route.test.ts`, `lib/settings-sections.test.ts`, `lib/release-held.test.ts`, `lib/photo-access.test.ts` (extend): review, release and removal are admin-only; no Captains section; `/admin` is no longer a private page.
- `app/(member)/review/page.test.tsx` (extend): a former captain is sent to the Feed.
- `lib/upload-outcome.test.ts`, `view-models/use-upload.test.tsx`, `view-models/use-upload-submit.test.tsx`, `components/upload-form.test.tsx`, `components/photo-review-note.test.tsx` (extend): one held sentence, naming an admin, with no setting.
- `content/copy.test.ts` (extend): the new sentences; no copy key mentions captains.
- `packages/core/src/definer-search-path-guard.integration.test.ts` (extend): covers the replaced functions.

String and colour resources: the sentences above in `content/copy/photo.ts`, `review.ts` and `upload.ts`; `content/copy/admin.ts` and `copy.nav.captains` are deleted, with `content/copy-key-paths.ts` updated. No colours.

Security checks

- One visibility rule (`can_read_photo`) still drives the table, the search and the image route (`app/api/v1/photos/[id]/image/[variant]/route.ts` reads the row through the member's own session), so nothing can disagree.
- Every path a captain used (see, release, remove, appoint) is proven closed by a test, and the check constraint stops a quiet return of the role.
- Nothing is granted; two functions and a page lose their callers and are removed, which shrinks what can be attacked.
- The family link and share links only ever list clear photos (`glance_photos` unchanged).

Database change

- Rollback `supabase/rollbacks/<stamp>_remove_batch_captains.down.sql`: drops the check; renames the table back and restores its select rule and grants; sets the role back to `captain` for every non-admin profile in it; restores the old `can_read_photo` signature and body, `photos_select`, `search_photos`, `held_photos`, `can_moderate_photo`, `remove_photo`, the `photos_moderate` rule, `appoint_captain`, `captain_review_enabled`, the flag row with its earlier value (the pre-check prints it) and the old guard.
- Pre-check: `ok` rows: every non-admin profile with the role `captain` has a `batch_captains` row and every row's non-admin profile has the role (if not, stop and tell Sunil before applying); the functions being replaced match their known fingerprints. KEEP rows: each captain (pass-out year and profile id, which only Sunil sees in his SQL editor), how many held photos each could see, the `captain_review` flag's value, counts of profiles by role, photos, tags and notices.
- Post-check: no profile has the role `captain`; no function or rule body mentions `batch_captains` or `captain_review`; `appoint_captain` and `captain_review_enabled` are gone; `retired_batch_captains` holds the KEEP number of rows and nothing is granted on it; admin, profile, photo, tag and notice counts match the KEEP rows.
- Order: the new app works on the old database (it only stops offering captain features), so Sunil merges and deploys first, then applies the migration and runs the post-check. Undo in reverse: the rollback file first, then the app.

**Extra exit checks:** on localhost, a former captain's account sees no held test photo in Feed, Batch or at its address, has no Review or Captains link, and `/admin` is gone; the uploader sees the photo in Me with the waiting badge; an admin releases it.

Ends with the Phase 4 summary.

## Phase 5: Feed order, newest posted first (database)

**Goal:** Sunil's answer 2: the Feed shows the newest posted photographs first, like Instagram. Batch uses the same order (it is the Feed filtered to one year), and Me already does.

**Branch:** `feature/social-p5-feed-order`.

Files to touch

- Migration `supabase/migrations/<stamp>_feed_newest_first.sql`:
  - `feed_photos(p_batch, p_decade, p_house, p_occasion, p_school_number, p_cursor_created_at timestamptz, p_cursor_id uuid, p_limit integer)` (security invoker, `search_path = ''`): the same columns and filters as `search_photos` and the same visibility (the row rules and `can_read_photo`), ordered by `created_at desc, id desc`, paged by those two values, `p_limit` capped at 48. Granted to `authenticated` only.
  - Index `photos_feed_order_idx on public.photos (created_at desc, id desc) where deleted_at is null` (if not exists).
  - `search_photos` stays for now, because the app running when the migration is applied still calls it. Phase 8's migration drops it and `photos_capture_order_idx`, once nothing calls them.
- App, in the same PR (merged after the migration is applied): `packages/core/src/queries.ts` reads the Feed and Batch through `feed_photos` with the new cursor; the capture-date cursor code goes. The viewer's details still show when the photo was taken.
- Types in `packages/core/src/database-functions.ts`.

Tests to write first

- `packages/core/src/feed-order.integration.test.ts` (integration, PGlite): newest posted first whatever the capture date; equal `created_at` ordered by id; walking every page with the cursor returns each visible photo exactly once; each filter returns the same set as `search_photos`; held photos only for the uploader and admins, exactly as `search_photos`; removed photos never; more than 48 refused; `anon` refused; the rollback drops the function and the index and leaves `search_photos` working.
- `packages/core/src/feed-query.test.ts` (unit): the cursor is built from the last row's `created_at` and id; arguments sent exactly as expected.
- `view-models/use-archive*.test.tsx` (hook, extend): pages join without duplicates; the end of the Feed is detected.

String and colour resources: none.

Security checks: security invoker, so the row rules decide; no grant to `anon`; the 48 cap stops one call from reading the whole archive.

Database change

- Rollback: drop the function and the index.
- Pre-check: Phase 4 applied (fingerprint of `can_read_photo`); `feed_photos` absent. KEEP: photo count.
- Post-check: function, index and grants as written; KEEP unchanged.
- Order: Sunil applies, then merges and deploys. Undo: the app first, then the rollback.

**Extra exit checks:** on localhost a newly uploaded test photo appears first on the Feed and first on its Batch; scrolling to the end of a long Feed shows every photo once.

Ends with the Phase 5 summary.

## Phase 6: Likes, counts and like notices (database)

**Goal:** Sunil's decisions 2 and 3 of the first round (members like a photograph and see how many likes it has; no comments) and his answer 3: the uploader gets a notice in the bell when someone likes their photograph.

**Branch:** `feature/social-p6-likes-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_photo_likes.sql`:
  - `photo_likes (photo_id → photos on delete cascade, profile_id → profiles on delete cascade, created_at, primary key (photo_id, profile_id))`, index on `photo_id`, row security on and forced.
  - Rules: a member reads only their own like rows; inserts only their own like, only while vouched, only on a photo they can read that is clear; deletes only their own. No updates.
  - `photo_like_summary(p_photo_ids uuid[])` (security definer, `search_path = ''`): for at most 48 ids (the page size), returns `photo_id, like_count, liked_by_me` only for photos the caller can read (it calls `public.can_read_photo`). Who liked is never returned. Granted to `authenticated` only.
  - Trigger `notify_photo_like` (security definer, `search_path = ''`) after a like is inserted: adds a `photo_like` notice for the photo's uploader with the liker as actor, unless the liker is the uploader. A unique partial index on `notifications (user_id, actor_id, photo_id) where kind = 'photo_like'` with `on conflict do nothing` gives at most one notice per liker per photo, so liking, unliking and liking again never sends a second one. Like notices are never emailed (the email sender only reads `photo_tag` notices; a test keeps it that way).
- App, merged and deployed before the migration is applied: `lib/notice-kinds.ts` (new) and `components/notification-list.tsx` show only notice kinds the app knows, so a `photo_like` notice (and later `photo_report`) never shows with the "tagged" wording before its screen phase.
- `packages/core/src/likes.ts` (new): `fetchLikeSummary`, `likePhoto`, `unlikePhoto`; types in `database.ts`.

Tests to write first

- `packages/core/src/photo-likes.integration.test.ts` (integration, PGlite): a member likes a clear photo once (a second like is a no-op, not an error), unlikes it; cannot like a held photo, a removed photo, or as a pending member; cannot read or delete another member's like; the summary counts correctly, says `liked_by_me`, returns nothing for a photo the caller cannot read, refuses more than 48 ids; removing a photo or a profile removes its likes; the uploader gets one notice per liker, none for their own like, none again after unlike and like; the notice is never picked for email; the rollback drops everything and leaves `photos` and existing notices untouched.
- `packages/core/src/likes.test.ts` (unit): the calls send exactly the expected arguments and turn errors into a typed failure.
- `lib/notice-kinds.test.ts` (unit): unknown kinds are skipped; `photo_tag` still shows.
- `definer-search-path-guard.integration.test.ts` (extend): covers `photo_like_summary` and `notify_photo_like`.

String and colour resources: none on screen yet.

Security checks: only the uploader learns who liked their photo, through their own notice; nobody can list likers; counts only for readable photos; the 48-id cap; one notice per liker per photo stops like-unlike spam; nothing is granted to `anon`.

Database change

- Rollback: drop the trigger, the notice index and `photo_like` notices, the function, then the table.
- Pre-check: Phase 5 applied; `photo_likes` absent. KEEP: photo and notice counts.
- Post-check: table, rules, trigger and grants as written; KEEP unchanged; `photo_likes` empty.
- Order: merge and deploy the notice-kind filter (this PR), then Sunil applies.

**Extra exit checks:** none beyond the standard ones.

Ends with the Phase 6 summary.

## Phase 7: Likes on screen and like notices in the bell

**Goal:** under every photograph, a row of actions: Like (a heart with its count) and Share; Report joins in Phase 9, making Sunil's three actions. Double-tap the photo to like it. Like notices appear in the bell.

**Branch:** `feature/social-p7-likes-ui`. Needs Phase 6 applied.

Files to touch

- `view-models/use-likes.ts` (new): reads summaries for the photographs on screen in one call per page, likes and unlikes with an instant change on screen that is undone if the server refuses.
- `components/photo-actions.tsx` (new): the one action row, used by the viewer and `/photo/[id]`: Like, Share (the Phase 3 sheet), each at least 44 px. Held photos show no row. The family view shows no row.
- `components/like-button.tsx` (new): heart, `aria-pressed`, count text.
- `lib/viewer-gestures.ts` and `view-models/use-viewer-gestures.ts`: a double tap (pure timing and distance rules) likes; it never unlikes.
- `components/archive-lightbox.tsx`, `app/(member)/photo/[id]/page.tsx`: the action row replaces the lone Share button.
- `lib/notice-kinds.ts`, `components/notification-list.tsx`: `photo_like` shows "<name> liked your photograph", linking to the photo.

Tests to write first

- `view-models/use-likes.test.tsx` (hook): one summary call per page; like then server error puts the count back and shows the copy's message; rapid taps send one request at a time.
- `lib/viewer-gestures.test.ts` (extend): double tap within the time and distance limits counts; two slow taps do not; a pinch is never a double tap.
- `components/like-button.test.tsx`, `components/photo-actions.test.tsx` (screens): names and pressed state from copy, count wording ("1 like", "12 likes"), no row on a held photo, axe passes.
- `components/notification-list.test.tsx` (screen, extend): the like notice's words from copy and its link; a removed photo's notice shows without a link.
- `lib/notice-kinds.test.ts` (extend): `photo_like` shows.

String and colour resources: `content/copy/likes.ts` (like, unlike, count wording, failure, the notice sentence). The heart's "liked" colour is a role token with its contrast pairs, on light, dark and the viewer.

Security checks: the client sends only a photo id; the server rules decide. The like button never reveals who liked; the notice names the liker only to the uploader.

**Database change:** none.

**Extra exit checks:** Sunil likes a test photo from a second account on localhost, reloads, the like and count are still there, and the uploader's bell shows one notice.

Ends with the Phase 7 summary.

## Phase 8: Reports, auto-hold and blocks (database)

**Goal:** the database side of reporting and blocking (Sunil's decision 10 of the first round; the App Store requires both for apps with member content) and his answer 4: a photo goes back to held automatically once 3 different members have reported it, until an admin looks.

**Branch:** `feature/social-p8-reports-blocks-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_reports_and_blocks.sql`:
  - `report_reason` enum (not from the school, offensive, privacy, other); `photo_reports (id, photo_id, reporter_id, reason, note ≤ 200 characters, created_at, resolved_at, resolved_by, resolution keep or remove)`, one open report per member per photo.
  - Rules: a vouched member files a report on a photo they can read; only admins read reports; no member updates or deletes. A daily cap per member (value in `packages/core/src/constants.ts`, checked against the SQL by a test).
  - Auto-hold: a trigger sets the photo to `held` (only the uploader and admins can then see it) when the number of different members with an open report on it reaches 3. The number lives once in `packages/core/src/constants.ts` as `REPORT_HOLD_THRESHOLD` and a test checks the SQL matches it.
  - `resolve_photo_report(p_photo_id uuid, p_remove boolean)` (security definer, `search_path = ''`, admin only): marks every open report on that photo resolved; Keep sets the photo clear again if reports held it; Remove calls `public.remove_photo`. New reports after a Keep count from zero.
  - A trigger adds a `photo_report` notice for each admin when a photo gets its first open report, and a `photo_report_hold` notice when reports hold it (no reporter name in either). Two kinds, so Phase 9 can word them differently; `photo_report_holds` records which photos reports held, readable by admins only.
  - `member_blocks (blocker_id, blocked_id, created_at)`, not self, rules: own rows only.
  - `can_read_photo` adds: not uploaded by someone the caller has blocked. The `notifications` select rule hides notices of every kind whose actor the member has blocked.
  - `search_photos` and `photos_capture_order_idx` are dropped (unused since Phase 5 is deployed), so the block rule is proven on the one feed function.
- `packages/core/src/reports.ts`, `packages/core/src/blocks.ts` (new) and types. No app change is needed first: Phase 6's notice-kind filter already hides `photo_report` until Phase 9.

Tests to write first

- `packages/core/src/reports-blocks.integration.test.ts`, `member-blocks.integration.test.ts`, `reports-blocks-undo.integration.test.ts` and `reports-blocks-checks.integration.test.ts` (integration, PGlite, split to stay under 300 lines): report once, a second report on the same photo is refused, the cap holds; a member cannot read any report, an admin can; two reports leave the photo clear, the third from a different member holds it, three from one member cannot; non-admins cannot resolve; Keep releases and closes all reports; Remove removes the photo and closes all its reports; admins get one notice on the first report and one when held, never per report; blocking hides the blocked member's photos from the blocker in the table, `feed_photos` and the image route's read, and their like and tag notices, but not from anyone else; unblocking restores; a member cannot see who blocked them; `search_photos` is gone; the rollback restores Phase 4's `can_read_photo`, the old `notifications` rule, `search_photos` and its index, and drops the rest.
- `packages/core/src/report-threshold.test.ts` (unit): the SQL threshold equals `REPORT_HOLD_THRESHOLD`.
- `definer-search-path-guard.integration.test.ts` (extend).

String and colour resources: none on screen yet; reason labels go in `content/copy/report.ts` in Phase 9.

Security checks: reporters are never shown to anyone but admins; admin notices hold a photo id, not the reporter; the one-report rule, the different-members count and the daily cap stop one member from holding a photo alone or flooding; blocks are private to the blocker.

Admins who block a member are not exempt: the block hides that member's photographs (held ones in Review included), notices and tag emails from the admin exactly as it does for any member (Sunil kept this as is, 19 December 2026).

Database change

- Rollback: drop the triggers, functions and tables; restore Phase 4's `can_read_photo`, the old `notifications` select rule, `search_photos` and `photos_capture_order_idx`; photos held by reports stay held (the rollback lists them for an admin to look at, rather than releasing anything unreviewed).
- Pre-check: Phase 5's app change is deployed (Sunil confirms, because `search_photos` is dropped); Phase 6 applied; KEEP: photo and notification counts; the current `can_read_photo` fingerprint.
- Post-check: fingerprints, grants, KEEP unchanged.
- Order: Sunil applies; this phase changes nothing on screen, so it can merge before or after.

**Extra exit checks:** none beyond the standard ones.

Ends with the Phase 8 summary.

## Phase 8b: No tag email to a member who has blocked the tagger (database and server)

**Goal:** found in Phase 8: the block hid the tagger's notices in the bell, but the tag email still went. Sunil's decisions: no tag email goes to anyone who has blocked the tagger, admins included; and the tag email functions move to the server, so no member's session can see from the list who is emailed or who has blocked them.

**Branch:** `feature/social-p8b-block-tag-email`. Needs Phase 8 applied.

- Migration `supabase/migrations/20261219200000_block_tag_email.sql`: `notify_photo_tag` still writes the notice (the bell hides it, as Phase 8 made it) but marks its email `skipped` when the member tagged has blocked the tagger. `tag_email_candidates`, `tag_emails_sent_today` and `complete_tag_email` are replaced by versions that take the tagger's id and run only for the service role; the old member-callable versions are dropped. The new `tag_email_candidates` also leaves out anyone who has blocked the tagger, so a block made between the tag and the send stops the email too. One-way: a tagger who has blocked the member they tag still lets the email go. No rows touched.
- App: `lib/tag-email-service.ts` (new) gives the server-only client; both routes that write tags (`photos/[id]/tags`, `uploads`) pass it and the tagger's id from the checked session to `deliverTagEmails`. Email statuses move to `TAG_EMAIL_STATUS` in `packages/core/src/constants.ts`; the email's words move to `content/tag-email.ts`.
- Tests: `block-tag-email.test.ts` and `apps/web/lib/tags.test.ts` (unit), `block-tag-email.integration.test.ts` and `block-tag-email-checks.integration.test.ts` (integration, PGlite).
- Rollback: roll the app back first, then drop the three server-only functions and put back all four as the hardening wrote them, with members' grants; notices already marked `skipped` stay skipped. Pre-check: Phase 8 applied, the four functions as the hardening wrote them, members' grants; KEEP notice counts by kind and email status. Post-check: new fingerprints, service role only, trigger on, Phase 8 untouched, KEEP unchanged.
- Order: apply the migration, then merge and deploy straight away. Between the two, tags save and reach the bell but no tag email goes.

## Phase 9: Report, block and review on screen

**Goal:** every photograph has its three actions, Like (with count), Share and Report (Sunil's answer 4); blocking sits inside the Report sheet; one Review screen lets admins handle held photos and reports. Community rules, privacy and contact pages, which the stores also ask for.

**Branch:** `feature/social-p9-report-block-ui`. Needs Phase 8 applied.

Files to touch

- `components/photo-actions.tsx`: Report joins Like and Share. Your own photos show Like and Share only.
- `components/report-sheet.tsx` and `view-models/use-report.ts` (new): pick a reason, optional note, send, thank-you message, then an offer to also block the uploader.
- `components/block-confirm.tsx` and `view-models/use-block.ts` (new): confirm, then the Feed refreshes without their photos.
- Settings: "Blocked members" with Unblock (`components/blocked-list.tsx`, new).
- `app/(member)/review/page.tsx`, `components/review-list.tsx`, `view-models/use-review.ts`: two parts, Held photos (marking those held by reports) and Reports (photo, reasons and counts, Keep or Remove). `lib/notice-kinds.ts` and `components/notification-list.tsx` show `photo_report` and `photo_report_hold` notices to admins, linking to Review.
- `app/(public)/rules/page.tsx`, `app/(public)/privacy/page.tsx` (new), linked from the footer and Settings, and a contact line in Settings. The contact address `founder@ai-borne.in` (Sunil's answer 6) lives once, in `content/contact.ts`, and every page and the store listings take it from there. Words are Sunil's to approve.
- Split `view-models/use-review.ts` if it passes 150 lines, so Held and Reports each have one view-model.

Tests to write first

- `view-models/use-report.test.tsx` and `view-models/use-block.test.tsx` (hooks): success, refusal (already reported, daily cap) with copy's message, busy state.
- `components/report-sheet.test.tsx`, `components/block-confirm.test.tsx`, `components/photo-actions.test.tsx` (screens, the last extended): reasons and words from copy, exactly Like, Share and Report in that order, own photo hides Report, axe passes.
- `components/review-list.test.tsx` (screen): reports listed for admins, held-by-reports marked, Keep and Remove call the view-model, axe passes.
- `app/(public)/rules/page.test.tsx`, `app/(public)/privacy/page.test.tsx` (screens): words from copy, the contact address from `content/contact.ts` as a `mailto:` link, axe passes.
- `content/contact.test.ts` (unit): the address appears nowhere else in the source.
- `lib/public-pages-boundary.test.ts` (extend): rules and privacy pages send no member code.

String and colour resources: `content/copy/report.ts`, `content/copy/block.ts`, `content/copy/rules.ts`, `content/copy/privacy.ts`; review words in `content/copy/review.ts`; the address in `content/contact.ts`.

Security checks: every action goes through the Phase 8 rules; the screen never shows a reporter's name; Remove asks for confirmation; the rules and privacy pages are static and public.

**Database change:** none.

**Extra exit checks:** on localhost three test accounts report a test photo; it disappears for everyone but the uploader and the admin, the admin sees the notices, opens Review and keeps it; blocking from the Report sheet hides that member's photos for the blocker only.

As built (19 December 2026), beyond the letter of the list above, for Sunil to confirm:

- Review's Reports part shows each report's note (never who wrote it), since the Report sheet asks for one and only admins read it.
- A photograph held by reports is marked in Held photographs and decided under Reports (Keep or Remove), so its reports close with the decision; it has no Allow of its own.
- Remove on Review asks for confirmation in both parts, Held and Reports.
- Settings gains "Blocked members" for every member and a "Rules and privacy" section with the contact line; the footer links both pages on every page.
- The rules words in `content/copy/rules.ts` and the privacy words in `content/copy/privacy.ts` were approved in December 2026.
- Two core reads were added for Review (`report-review.ts`) and the bell's name read became `member-names.ts`, shared with the blocked list. No database change.

Ends with the Phase 9 summary.

## Phase 10: Share links for one photograph or one album (database)

**Goal:** the database side of "share any photo or album from any screen" (decision 4 of the first round) with "Shared by <name>, Batch of <year>" (decision 8). Each member's link is their own, so the family view can say who shared it. Sunil's answer 5: links never expire, and each can be revoked (members their own, admins any). An album is a batch, the member's own photographs or the whole archive. The old whole-archive family link (`/g/…`) keeps working until Sunil retires it.

**Branch:** `feature/social-p10-share-links-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_share_links.sql`:
  - `share_kind` enum: `photo`, `batch`, `member` (the sharer's own photographs), `archive`.
  - `share_links (id, token_hash unique 64 hex, created_by → profiles, kind, photo_id, batch_year, created_at, revoked_at)` with checks that each kind has exactly its own target; one live link per member and target; no expiry column. Row security on and forced; no grant to `anon` or `authenticated` (like `archive_glance`), so only the server's service role reads it.
  - `shared_photos(p_token_hash, cursor…, p_limit)` (security definer, `search_path = ''`, service role only): clear, not removed photos of that link's target, newest posted first, nothing if the link is revoked or the sharer is no longer a member.
  - `share_link_header(p_token_hash)`: the sharer's username and pass-out year, the kind and the batch year. Nothing else about the sharer.
  - Guesses reuse `glance_guesses` and its limits.
- `packages/core/src/share-token.ts` (new): the token code from `glance-token.ts`, generalised to any subject, so one implementation serves both (DRY); `glance-token.ts` then calls it.
- `packages/core/src/share-links.ts` (new) and types.

Tests to write first

- `packages/core/src/share-links.integration.test.ts` (integration, PGlite): each kind lists exactly its photos, never a held or removed one; a link still works after any amount of time; a revoked link lists nothing; a sharer who is no longer vouched lists nothing; the header returns only name, year, kind and batch; `anon` and `authenticated` cannot read the table or call the functions; one live link per member and target; the rollback drops everything.
- `packages/core/src/share-token.test.ts` (unit): tokens are 43 URL-safe characters, derived the same way twice, different per link, and the stored value is only the hash; glance tokens are unchanged (existing `glance-token.test.ts` stays green).

String and colour resources: none.

Security checks: only hashes are stored; tokens have 256 bits; lookups are rate-limited per hashed address; the family side can never reach a held or removed photograph; the sharer's school number is never returned. Because links never expire, revoking is the only way to end one, so it must take effect on the very next request (tested in Phase 11).

Database change

- Rollback: drop functions, table, enum.
- Pre-check: Phase 8 applied; KEEP: photo count, `archive_glance` row present.
- Post-check: grants exactly as written; KEEP unchanged.

**Extra exit checks:** none beyond the standard ones.

As built (20 December 2026), beyond the letter of the list above, for Sunil to confirm:

- Migration `20261220120000_share_links.sql`. A third, private function `share_link_live(text)` holds the "is this link live" rule (not revoked, and the sharer can still open the archive: vouched, or vouching off, as `is_vouched()`), so both service-role functions use one rule. Nobody may call it directly, not even the service role.
- The service role may read and add links and change `revoked_at` only (a column grant): it cannot retarget or delete a link. A link goes with its sharer's account and with the photograph it shares (both references cascade).
- A share token is the HMAC of `share|<link id>`, so Phase 11 makes the link's id first (`crypto.randomUUID()`), derives the token, and writes only the hash (`shareLinkRow`). The `share|` prefix means a share token can never equal a glance token; glance tokens are unchanged (pinned in `share-token.test.ts`).
- Neither function returns any member's id or school number; `fetchShareHeader` refuses an answer with any column beyond the four.
- `database.ts` was near 300 lines, so the family link tables moved to `database-family-links.ts`.

Ends with the Phase 10 summary.

## Phase 11: Family view and family links in the share sheet

**Goal:** a family member opening a shared link sees the photographs in the square grid, "Shared by Ravi, Batch of 1998" at the top, and "Are you an alumnus? Join" at the end. The share sheet makes these links for the photo, the batch, my photographs or the archive.

**Branch:** `feature/social-p11-family-view`. Needs Phase 10 applied.

Files to touch

- `app/s/[token]/route.ts` (new): checks the token (rate-limited), sets a private, http-only cookie holding the link's hash, redirects to `/shared`, `no-referrer`, `noindex`; the same pattern as `app/g/[token]/route.ts`.
- `app/shared/page.tsx` and `app/shared/layout.tsx` (new), `view-models/use-shared.ts` (new), reusing `components/photograph-gallery.tsx`: the header line, the grid, the viewer with the details sheet (names only, no school numbers, no actions), and the Join line linking to `/`.
- `app/api/v1/shared/photos/route.ts` and `app/api/v1/shared/photos/[id]/image/[variant]/route.ts` (new): service role, `thumb` and `display` only, the photo must belong to the cookie's link; same headers as the glance image route. `lib/glance-image.ts` is generalised so both image routes share it.
- `middleware.ts` matcher, `lib/private-paths.ts`, `public/sw.js` test list: the new paths.
- `app/api/v1/shares/route.ts` (new): a member asks for a link for a target; the server checks with the member's own session that they can see it and that it is clear, then makes or reuses the link with the service role. `app/api/v1/shares/[id]/revoke/route.ts` (new): own links, or any for admins.
- `lib/share-targets.ts`: "Share with family" for every context. Settings: "Shared links" with Revoke.
- `app/glance/page.tsx`: the old link's page uses the same family view (its header says "Shared by" the link's maker).

Tests to write first

- `lib/shared-header.test.ts` (unit): "Shared by <name>, Batch of <year>" from copy; a missing year leaves the batch part out.
- `lib/share-route.test.ts` (integration, fake Supabase): signed out gets 401; a held, removed or unreadable photo gets 404; a second request returns the same link; revoke works for the owner and admins only; a revoked link fails on the very next request.
- `lib/shared-image-route.test.ts` (integration): no cookie 401; a photo outside the link 404; `master` refused; headers `private`, `nosniff`, `ETag`.
- `app/shared/page.test.tsx` (screen): header line, grid, Join line from copy, axe passes.
- `lib/service-worker.test.ts` (extend): nothing under `/shared`, `/s/` or `/api/v1/shared` is ever cached.
- `lib/middleware-matcher.test.ts` (extend).

String and colour resources: `content/copy/shared.ts` (header line, Join line, revoke words); share sheet option names in `content/copy/share.ts`.

Security checks: the token never sits in a page address after the first redirect, is never logged and never stored in plain; family visitors get no member session and no original file; the family view shows no school numbers; revoking takes effect on the next request.

**Database change:** none.

**Extra exit checks:** Sunil shares a test photo from the viewer, opens the link in a private window, sees the header and the Join line, revokes it, reloads, and the photos are gone.

Revised by Sunil on 20 December 2026 (these replace the share-link parts above where they differ):

1. Share a photo sends the photograph itself (the screen-size copy, never the original) through the device's share sheet, with one short line and the Join link. No share link is made; where files cannot be shared, the photograph is saved instead.
2. Share a batch makes a family link for that batch, ending 72 hours after it is made. Visitors see only cleared photographs, "Shared by <name>, Batch of <year>" at the top and "Are you an alumnus? Join" at the end; they cannot like, report, upload or see any other member's details.
3. No whole-archive link and no member's-photos link: the database refuses any kind but a batch.
4. A new migration adds the expiry to share links, enforced in the one private "is this link live" rule (expired behaves like revoked). Existing links, the whole-archive family link included, get 72 hours from when it is applied. Nobody can extend a link; sharing again makes a fresh one.
5. Settings lists the member's own links with when each ends, and Revoke.

As built (20 December 2026):

- Migration `20261220140000_share_link_expiry.sql` (with rollback and read-only pre and post checks). `share_links.expires_at` and `archive_glance.expires_at`, both never empty. A before-insert trigger allows only `batch`, sets the made and end times itself, and caps a member at 20 live links (`SHARE_LINK_LIVE_LIMIT`). A trigger on both tables refuses any later end. The one-live-link index is dropped, so sharing again makes a fresh link. `share_link_live` checks the end; `share_link_photos` (private) holds "what a live link shows" once, read by `shared_photos` and the new `share_link_shows` (service role only, for the image route). `glance_photos` checks the old link's end, and the service role may only read `archive_glance`, so the whole-archive link can be neither made nor replaced.
- The old link's make and replace routes, the Admin section in Settings and its button are gone. `/g/…` and `/glance` keep working until the old link ends, then say it is not current.
- The family view hides every member's name, the uploader's and the tagged ones too (decision 2), not only school numbers.
- Retiring the old whole-archive link's code and table once it has ended is a later decision for Sunil; nothing about it can be removed before then without cutting the link off early.
- Fix after applying (20 December 2026): live, the service role kept remove, empty, reference, trigger and maintain on `archive_glance` (Supabase's default grants; the migration revoked only add and change), so the post-check's row 6 said not ok. `20261220160000_glance_read_only.sql` leaves it read only, with its own rollback and checks; Phase 11's post-check is run again after it.

Ends with the Phase 11 summary.

## Between Phases 11 and 12: base table rights (least privilege)

**Branch:** `feature/security-hardening-base-tables`.

- Migration `20261220180000_base_table_rights.sql` (with rollback and read-only pre and post checks) leaves each role only the rights the app uses on `profiles`, `vouches`, `photos`, `photo_tags` and `notifications`, column by column, and nothing to anyone on `glance_guesses_id_seq` (an identity column needs none). No row, row rule, function or trigger changes; `rls_auto_enable` and the temporary-table right are not touched.
- The audit is data: `packages/core/src/base-table-rights.ts` lists every right each role keeps and the flow that needs it. `base-table-flows.integration.test.ts` runs every app flow on these tables, as the role the API uses, before and after.
- For later phases (Phase 14's account deletion included): a new table, function or sequence in `public` still gets Supabase's default rights for `anon`, `authenticated` and `service_role`, so each migration revokes them and grants only what it needs. A new column on `profiles`, `photos` or `notifications` needs `grant select (<column>)` to `authenticated`, because the app reads those tables with `select *`; add it to the audit too, and the flow tests will hold it. A new server-side read or write on these tables needs its columns granted to `service_role`.

## Phase 12: Public counts (database)

**Goal:** Sunil's decision 7 of the first round: real counts of alumni and batches for the landing page, with no per-person data and no way to show anything but the real figures.

**Branch:** `feature/social-p12-public-counts-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_public_counts.sql`: `public_counts()` (security definer, `search_path = ''`, granted to `anon` and `authenticated`) returns one row: `alumni` (profiles that can open the archive now: vouched, or every profile while vouching is off, the same rule as `is_vouched()`) and `batches` (distinct pass-out years among them). Only two whole numbers; no names, years, houses or lists.
- `packages/core/src/public-counts.ts` (new): calls it and parses the result into a `RealCounts` type that can only be made from that parse (a private brand), or `null` on any error or odd value.

Tests to write first

- `packages/core/src/public-counts.integration.test.ts` (integration, PGlite): counts match the seeded members with vouching on and off; pending profiles are not counted while vouching is on; `anon` can call it and still cannot read `profiles`; the result has exactly two columns; the rollback drops it.
- `packages/core/src/public-counts.test.ts` (unit): for any whole number from the database, the parsed value is that number exactly; negatives, fractions, strings and missing fields give `null`; there is no other way to build `RealCounts`.

String and colour resources: none.

Security checks: aggregates only; nothing that names, dates or locates a member; no new grant on any table.

Database change: rollback drops the function. Pre-check: `public_counts` absent; KEEP: profile count. Post-check: grants exactly `anon` and `authenticated`; calling it as `anon` returns one row.

**Extra exit checks:** none beyond the standard ones.

Drafted (21 December 2026): `20261221120000_public_counts.sql`, with its rollback and read-only checks; not applied. The post-check also compares the two numbers with the same figures counted straight from `profiles`, and fingerprints the function's body, so a change that adds to the figures says not ok. A pending member's batch is counted only while vouching is off.

Ends with the Phase 12 summary.

## Phase 13: Landing page (photographs, real counts, Google sign-in)

**Goal:** the first screen a visitor sees: Sunil's chosen photographs with their credits, the real number of alumni and batches, and one "Continue with Google" button (decision 9 of the first round). Phase 16 adds "Continue with Apple" beside it.

**Branch:** `feature/social-p13-landing`. Needs Phase 0's choice and Phase 12 applied.

Files to touch

- `public/landing/` (new): the chosen photographs, resized and with all metadata stripped, in the sizes the page needs.
- `content/landing-photos.ts` (new, the one list): file, alt text, and for each: source (own, or the Commons file page), author, licence, licence link, credit line.
- `app/(public)/page.tsx`, `lib/home-screen.ts`: hero photograph, counts line, sign-in. `components/landing-counts.tsx` (new) accepts only `RealCounts`; it renders nothing when the value is `null` or a count is 0.
- `lib/public-counts-server.ts` (new): reads `public_counts()` with the anonymous key on the server, with a short in-worker cache; no member code reaches the landing bundle.
- `app/(public)/credits/page.tsx` (new) and a credit line under each photo.
- `components/login-form.tsx`, `content/copy/login.ts`: "Continue with Google"; Turnstile stays.
- `performance-budget.json` and `lib/performance-budget.ts`: a `landingImageBytes` limit. `e2e/landing.spec.ts`: counts hidden without a database, photos loaded, accessibility score still at least 95.

Tests to write first

- `lib/landing-photos.test.ts` (unit): every file in `public/landing/` has exactly one entry and every entry has its file; every licence is in the allowed list (own, CC0, Public Domain, CC BY, CC BY-SA); every non-own entry has an author, a source link on `commons.wikimedia.org` and a credit line; no file carries EXIF, GPS or XMP (read with `exifr`).
- `components/landing-counts.test.tsx` (screen): shows exactly the numbers given; renders nothing for `null` or 0; axe passes.
- `lib/public-counts-guard.test.ts` (unit): the landing count files contain no number other than 0 and 1 and no arithmetic on the counts, so the screen can only ever show what the database returned.
- `app/(public)/home.test.tsx` (screen, extend): hero alt text and credit from content, sign-in button words, axe passes.
- `lib/landing-bundle.test.ts` (extend): still no Supabase browser client in the landing bundle.
- `lib/performance-budget.test.ts` (extend): the new limit is valid.

String and colour resources: `content/copy/home.ts` (counts line with plural rules, credits words), `content/copy/login.ts`; the photo overlay's scrim is a token with its contrast pair.

Security checks: only licensed or owned images, enforced by the test; metadata stripped; the counts call uses the anonymous key and returns aggregates only; nothing about members on the public page; Sunil's photos only with his stated consent from Phase 0.

**Database change:** none.

**Extra exit checks:** Sunil checks the landing page on a phone and on a computer, in light and dark; the counts match what he expects from the database.

Done (21 December 2026), adjusted by Phase 0's choice: the hero is the original fort illustration, inlined by `components/landing-illustration.tsx` (the Phase 0 SVG moved there, so it has one source), its words in `copy.home.art`. It is listed in `content/landing-photos.ts` as own work; its screen test allows only plain shapes in place of an EXIF check. No photograph, so `public/landing/` is empty and there is no credits page or scrim token; the photograph rules stay in `lib/landing-photos.ts` for any photo added later. The "not affiliated" sentence stays in the footer of the landing page. The counts cache is `PUBLIC_FACTS_CACHE_MS` in `packages/core/src/constants.ts`.

Ends with the Phase 13 summary.

## Phase 14: Account deletion (database)

**Goal:** a member can delete their own account from the app, which both stores require for apps where people create accounts. Sunil's answer 7: a deleted member's photographs go with them. Today several tables point at `profiles` without a rule for what happens when a profile goes, so deletion would be refused.

**Branch:** `feature/social-p14-account-deletion-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_account_deletion.sql`, one rule per reference:
  - `photos.uploader_id`: cascade (the member's photographs go, with their tags, likes, reports and notices, which already cascade from `photos`).
  - `photos.deleted_by`, `photo_tags.created_by`, `notifications.actor_id`, `vouches.vouched_by`: set to empty (columns made nullable where needed); the bell shows the anonymous wording for a notice whose actor left.
  - `photo_likes`, `photo_reports.reporter_id`, `member_blocks`, `share_links`: cascade (already, from Phases 6, 8 and 10).
  - `retired_batch_captains` (kept since Phase 4 only for that phase's rollback) is dropped. From here on Phase 4 cannot be rolled back; its pre-check KEEP rows remain the record of who was captain.
  - `archive_glance.created_by`: the last admin cannot delete their account; if the link's maker leaves, the row moves to another admin (the old family link then stops working, which the screen warns about).
  - `account_deletion_preview()` (security invoker): how many photographs, likes and links will go, for the confirm screen.
- `packages/core/src/account-deletion.ts` (new).

Tests to write first

- `packages/core/src/account-deletion.integration.test.ts` (integration, PGlite): deleting the auth user removes the profile, their photographs and everything that cascades from both; other members' rows survive with an empty pointer; another member's likes and tags on the deleted photos go too; the last admin is refused; the preview counts match; `retired_batch_captains` is gone; the rollback restores every old reference and refuses to run if empty pointers now exist (it says so instead of half-running).

String and colour resources: none.

Security checks: nothing here can delete another member; the preview runs as the member; R2 files are handled in Phase 15 by the server, never by the browser.

Database change: rollback as above (it cannot bring back `retired_batch_captains`, and says so). Pre-check: every reference to `profiles` listed with its current rule (KEEP); counts of rows that would become empty. Post-check: the new rules exactly as written.

**Extra exit checks:** none beyond the standard ones.

Drafted (21 December 2026): `20261221140000_account_deletion.sql`, with its rollback and read-only checks; not applied. Two changes from the list above, both because of what is live: `notifications.actor_id` already cascades (Phase 6), so a notice naming a member who left goes with them and the bell needs no anonymous wording; and `account_deletion_preview()` runs as its owner (empty search_path, takes nothing, reads only `auth.uid()`'s rows, members only), because members hold no right on `share_links` and an invoker would need a new table right. The guard is `guard_account_deletion()` (a trigger before a profile is deleted, error `P4030` = `DB_ERROR_CODES.lastAdmin`), with the private helper `other_admin(uuid)`. The whole-archive family link moves to another admin and ends at once, or goes if no admin is left. The pre-check's SAVE row prints who was captain before `retired_batch_captains` is dropped. No table right changes, so `base-table-rights.ts` lists nothing new.

Ends with the Phase 14 summary.

## Phase 15: Account deletion in Settings

**Goal:** Settings, Account, "Delete my account": a sheet that says what will go (including every photograph they posted), asks the member to type their school number, checks Turnstile, deletes, and signs out.

**Branch:** `feature/social-p15-account-deletion-ui`. Needs Phase 14 applied.

Files to touch

- `app/api/v1/account/delete/route.ts` (new): checks the session, Turnstile and the typed school number; lists the member's photograph keys with their session; deletes each photo's files from R2 (`thumb`, `display`, `master`, any repair marker) through `lib/r2.ts`; then deletes the auth user with the service role, which cascades; clears the cookies.
- `view-models/use-delete-account.ts`, `components/delete-account-sheet.tsx` (new).
- `content/copy/settings.ts`: the warning, the counts sentence, the confirm words.

Tests to write first

- `lib/account-delete-route.test.ts` (integration, fake Supabase and R2): signed out 401; wrong school number 400; failed Turnstile 403; files deleted before the user; a storage failure stops before the user is deleted and says so; success signs out.
- `view-models/use-delete-account.test.tsx` (hook) and `components/delete-account-sheet.test.tsx` (screen): the button stays disabled until the number matches; counts shown, with the photographs named first; axe passes.

String and colour resources: as above; the destructive button uses the existing error and action tokens.

Security checks: only the signed-in member's own account and files; storage keys built from photo ids, never from the request; the service role key never leaves the server; Turnstile stops scripted deletion.

**Database change:** none in Phase 15 itself; Phase 15b adds `own_photo_ids()` (below).

**Extra exit checks:** a throwaway Google account on localhost uploads one photo, deletes itself, and the photo's files are gone from R2 (Sunil checks the bucket).

Built (21 December 2026), no database change. The steps live in `lib/account-delete.ts` (the route only hands it the real session, Turnstile, storage and admin delete), the member's own reads in `lib/account-member.ts`, and the test is `lib/account-delete-route.test.ts` on `node:test` with fakes for the session, the bucket and the sign-in service. Order: session, service role set, Turnstile (action `delete_account`), the typed school number, then the preview (`last_admin` refused with the sheet's own sentence before any file goes, because Supabase's sign-in service does not pass the database's `P4030` code back; the route still maps it if it ever does), then every file of every listed photograph (`photoFileKeys`: thumb, display, the old WebP display, master, repair marker), then the auth user, then the session cookies and `Clear-Site-Data`. `deletePhotoObjects` now fails when storage refuses (it used to ignore the answer), sends at most six remote deletes at once and at most 1000 keys per bound-bucket call. The list is what the member's own session can see, so it covers every photograph the preview counts; photographs an admin had already removed are not visible to that session, which Phase 15b fixes.

**Phase 15b (fixes on the same PR, 21 December 2026).** Two gaps closed:

1. *Files of removed photographs.* The member's own session cannot read a photograph an admin removed, so its files stayed in R2. New migration `20261221160000_own_photo_ids.sql`: `own_photo_ids()` returns `table (id uuid)`, the id of every photograph the signed-in member (`auth.uid()`) posted, removed and held ones included, in id order. Security definer, empty search_path, stable, takes nothing; Supabase's default rights revoked, then granted to `authenticated` only (not `anon`, not `service_role`). Rollback `supabase/rollbacks/20261221160000_own_photo_ids.down.sql`; read-only checks `supabase/checks/20261221160000_own_photo_ids.pre.sql` and `.post.sql` with KEEP rows. `lib/account-member.ts` now lists ids with `rpc("own_photo_ids")`, a page of 1000 at a time; it no longer reads `photos` as the member. Tests run on PGlite with Supabase's real default grants (`packages/core/src/own-photo-ids*.integration.test.ts`, plus a case in the definer search_path guard).
2. *Workers Free plan (about 50 subrequests per request).* Deletion now runs in rounds. Every round checks the session, the service role, the typed school number and the preview (not the last admin). The first round must pass Turnstile; a later round must instead carry the progress token the previous round signed. Each round deletes every file of at most `PHOTOS_PER_ROUND` photographs (4: 5 files each, a remote delete tried at most `R2_DELETE_ATTEMPTS` = 2 times, plus 10 kept for the other calls, stays within 50), then answers 202 with the next token and how many photographs are left. Only the round that finds no photograph left deletes the auth user, then ends the session. If storage fails, the round stops and the account is kept ("could not all be deleted from storage, so your account was kept"); a later round that stops before storage says some photographs went ("Deleting stopped part-way…"), never "Nothing was removed". The browser (`lib/account-delete-request.ts`) follows the rounds by itself and the sheet shows "Deleting… N photographs left. Keep this page open." It stops if the count fails to go down twice in a row. Correct on the Paid plan too: the same rounds, just well under its limit.
   - The progress token (`lib/account-delete-progress.ts`): the last photograph id done, a SHA-256 digest of every id up to it, and an end time 10 minutes on, signed with HMAC-SHA-256 under a key derived by HKDF from the server-only service role key with its own purpose label. It is bound to the member's id. A changed, stale, foreign or malformed token gets 403 and nothing is deleted. If a photograph appears behind the cursor between rounds, the digest no longer matches and the next round starts again from the first photograph (deleting an already-deleted file is harmless), so no file is ever skipped before the member is deleted.
   - Why this design: it keeps every check on every round, needs no new secret, table or queue, and the server never trusts the browser about which files are gone. Limit: listing ids costs one subrequest per 1000 photographs, so on the Free plan a member with more than about 3000 photographs would need a larger reserve.

**Database change (15b):** `20261221160000_own_photo_ids.sql`, not applied. Apply it before the Phase 15 app goes live: pre-check, migration, post-check.

Ends with the Phase 15 summary.

## After Phase 15: cleanup phase

**Branch:** `feature/cleanup-landing-copy-db-tidy`.

- Landing copy: the open-mode line no longer says there are no photographs; every landing line is now true whatever the count, and a unit test and a screen test refuse any landing words that state a number of photographs (the landing page has no photograph count to show).
- Migration `20261221180000_privilege_tidy.sql` (with rollback and read-only pre and post checks): the server keeps nothing on `app_flags` (only `vouching_enabled()` reads it, as the owner) and only read `client_hash, created_at`, add `client_hash` and remove on `glance_guesses` (`apps/web/lib/family-entry.ts`); `glance_guesses_id_seq` is revoked again from everyone (already done live by `20261220180000`); `photos_moderate` loses its soft-delete branch, which a removed row could never pass because of the read rule. `retired_batch_captains` needs nothing: Phase 14 dropped it. The audit in `packages/core/src/base-table-rights.ts` now covers both tables.
- Not touched: the old whole-archive link's read code and `archive_glance`, until the link has ended (around 23 December 2026).

## Phase 16: Sign in with Apple

> **Built as Phase 18 (27 December 2026)**, after Sunil lifted the earlier "deferred" note on 26 December. What differs from the plan below: the list of providers is `SIGN_IN_PROVIDERS` in `packages/core` with `lib/sign-in-providers.ts`; the name rule is `displayNameFromSignIn` in `packages/core`; there is a database change (18a, a second sign-in only when the member asked); Apple's token is not stored, so a member with Apple connected goes to Apple once more before the account is deleted. The settings are in [the security settings runbook](../runbooks/security-settings.md#sign-in-supabase-apple-and-google).

**Goal:** Sunil's answer 8: "Continue with Apple" beside "Continue with Google", on the website and later in both apps, so the iPhone app meets App Store guideline 4.8 and both apps can be released together. Same Supabase sign-in, same Turnstile, same profile form and vouching.

**Branch:** `feature/social-p16-apple-sign-in`. No new dependency (Apple is a built-in Supabase sign-in provider). Starts only after Sunil has done steps 1 to 8 of the guide below; the session walks him through them one at a time, at his pace.

Files to touch

- `lib/auth-providers.ts` (new, the one list): Google and Apple, each with its copy key and Supabase provider name. `components/login-form.tsx` and `view-models/use-login.ts` draw a button per entry and pass the provider through; Turnstile still comes first.
- The Apple button follows Apple's rules (Apple's logo, "Continue with Apple", black on light and white on dark, at least as large as the Google button). Its colours are role tokens with contrast pairs; the logo is one inline SVG component from Apple's published artwork.
- `lib/display-name.ts` (new, replacing `displayNameFromGoogle`): reads a name from either provider. Apple sends the name only at the first sign-in and may send none; then the existing profile form asks for it.
- One alumnus, one account: a second account that types an existing school number is already refused (`profiles_school_number_key`); the screen now says to sign in with the first method and connect Apple from Settings. Settings, Account shows which sign-ins are connected, with "Connect Apple" or "Connect Google" through Supabase's identity linking.
- Hide My Email: members may give Apple's relay address. Tag emails reach it only once Sunil has registered the sending address with Apple (guide step 7); the email sender accepts relay addresses.
- Account deletion (Phase 15's route) also revokes the member's Apple sign-in, which Apple requires for apps offering Sign in with Apple. The session's first task is to confirm, from Supabase's and Apple's current documents, how the token to revoke is obtained. If Apple's refresh token has to be kept, it is stored encrypted in a service-role-only table, and this phase becomes a database phase with the usual four files and the order rules above.

Tests to write first

- `lib/auth-providers.test.ts` (unit): exactly Google and Apple, in that order, each with copy and a provider name Supabase accepts.
- `components/login-form.test.tsx` (screen, extend): both buttons from copy, equal size, Apple's colours from tokens in light and dark, axe passes.
- `view-models/use-login.test.tsx` (hook, extend): the chosen provider is passed; no sign-in without Turnstile.
- `lib/display-name.test.ts` (unit): Google names, Apple's first-time name, no name gives `null`, an email is never used as a name.
- `lib/auth-return.test.ts` (unit, new or extend): an Apple return lands on `/auth/callback` with the same safe `next` rules.
- `lib/account-delete-route.test.ts` (extend): Apple's revoke runs before the user is deleted; its failure stops the deletion and says so.
- `content/theme-contrast.test.ts` (extend): the Apple button's pairs.

String and colour resources: button words, connect and linked-account words in `content/copy/login.ts` and `content/copy/settings.ts`; Apple button colours as role tokens.

Security checks: Apple's private key (`.p8`), Key ID and client secret live only in Sunil's password manager and the Supabase dashboard (or as a Worker secret if revoking needs it), never in the repository, `.dev.vars`, chat or logs; sign-in uses Supabase's PKCE flow with its own state and nonce; the return address is limited to `/auth/callback`; linking needs the member to be signed in to both accounts.

**Database change:** none, unless the token check above requires one.

**Sunil's step-by-step guide (do these when the session reaches this phase; it will guide you live)**

Menu names are as of December 2026. If a screen looks different, stop and tell the session; it will check the current Apple or Supabase page with you.

1. **Pick the app's ID.** The session proposes one, such as `com.ajinkyans.app`. It is used by both stores and can never change after the first upload, so say yes only when it looks right.
2. **Register the App ID.** developer.apple.com, Account, Certificates, Identifiers & Profiles, Identifiers, the plus button, App IDs, App. Description "Ajinkyans", Bundle ID "Explicit" with the ID from step 1. Tick "Sign in with Apple". Continue, Register.
3. **Register a Services ID (for the website).** Identifiers, plus, Services IDs. Description "Ajinkyans web sign-in", identifier the app ID plus `.web` (for example `com.ajinkyans.app.web`). Register, open it, tick "Sign in with Apple", Configure. Primary App ID: the one from step 2. Domains: your Supabase project's address without `https://` (Supabase, Project Settings, API, Project URL). Return URL: that address followed by `/auth/v1/callback`. Save, Continue, Save.
4. **Make a key.** Keys, plus. Name "Ajinkyans Sign in with Apple", tick "Sign in with Apple", Configure, choose the App ID from step 2, Save, Continue, Register. Download the `.p8` file: Apple lets you download it only once. Write down the Key ID shown, and your Team ID (Membership details).
5. **Turn Apple on in Supabase.** Supabase dashboard, Authentication, Sign In / Providers, Apple, enable. Client IDs: the Services ID from step 3 and the App ID from step 1, separated by a comma. Secret key: make it with the generator in Supabase's Apple guide, from the Team ID, Key ID, Services ID and the `.p8` file's contents, then paste it in and save. This secret lasts at most six months: put a reminder in your calendar five months from that day to make a new one, or Apple sign-in stops working.
6. **Allow linking.** Supabase, Authentication, the setting that allows manual identity linking: on. This is what lets a member connect Apple to their Google account in Settings.
7. **Let Apple's relay accept our emails.** Certificates, Identifiers & Profiles, Services, "Sign in with Apple for Email Communication", Configure. Add the domain and the exact from-address that tag emails are sent from (the session tells you which setting holds it, never the value itself). Apple checks the domain's SPF record; if it fails, the session helps you fix the record with your email provider.
8. **Store the key safely.** Put the `.p8` file, Key ID and Team ID in your password manager, then delete the file from Downloads. Never paste the key or the secret into chat, an email or the repository. Tell the session only "done".
9. **Test it (after the phase's code is ready).** On localhost, sign in with Apple choosing "Hide My Email". You should reach the profile form, then be vouched like any member. Tag yourself in a test photo from another account and check the email arrives through the relay. Then, in Settings, connect Apple to an existing Google test account.

**Extra exit checks:** step 9 passes; signing in with Google still works; the test accounts and photos are listed for removal.

Ends with the Phase 16 summary.

## Phase 17: Capacitor readiness (iPhone and Android)

> **Deferred (21 December 2026).** Sunil: "we'll convert the current web app into apple/ android app, once current web app stabilises." It still follows Phase 16, so both wait for the same go-ahead.

**Goal:** Sunil's decision 10 of the first round: the same app on iPhone and Android, wrapped with Capacitor, and his answer 8: both are released on the same day. This phase makes the wrapper and the small web changes it needs; store submission is a separate step on Sunil's yes. He already has the Apple Developer and Google Play Console accounts (answer 9).

**Branch:** `feature/social-p17-capacitor`. New dependencies, from Sunil's Capacitor decision, listed in the PR with their versions and licences: `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`, `@capacitor/app`, `@capacitor/browser`, `@capacitor/share`, `@capacitor/status-bar`, `@capacitor/splash-screen`. Xcode and Android Studio on the Mac.

What changes

- `apps/mobile/` (new workspace package): `capacitor.config.ts` loads the live site (`server.url` on `https://ajinkyans.com`), because the app is drawn on the server and cannot be bundled as static files. Navigation stays on the site's own host; everything else opens outside the app. `ios/` and `android/` native projects with the app ID from Phase 16; icons and splash from `apps/web/scripts/brand-images.ts`.
- Sign-in: Google refuses sign-in inside an embedded web view, so the app opens Google or Apple sign-in in the system browser (`@capacitor/browser`), and the return comes back through a universal link (iOS) or app link (Android) to `/auth/callback` inside the app. `public/.well-known/apple-app-site-association` and `public/.well-known/assetlinks.json` (new, with the middleware and service worker rules updated). The Supabase redirect list gains the app's return address (Sunil's step in the Supabase dashboard, guided by the session).
- `lib/native-share.ts`: the Capacitor version behind the Phase 3 interface; `lib/platform.ts` (new) picks it.
- Status bar and safe areas: Phase 1's tokens already pad for notches and the home indicator; the status bar follows the theme.
- The Android back button already closes sheets and the viewer, because both use browser history.
- Photo picking uses the existing file input, which opens the system photo picker; `Info.plist` gets the photo-library and camera reasons (words from content), Android needs no storage permission for the picker.
- `README.md`: the "Do not add a WebView wrapper" and Expo lines are replaced with the Capacitor setup.

What stays web

- Every screen, the server, the database, the row rules, uploads and image delivery, Turnstile, the family links and the landing page. The app is the website in a native frame; a fix to the site reaches the app without a store update.
- The service worker stays web-only (it is skipped inside the app).
- Family links always open in a browser, never require the app.

Tests to write first

- `apps/mobile/capacitor-config.test.ts` (unit): the URL is `https://` on the site's host; navigation is limited to that host; no cleartext, no debugging in a release build; the app ID matches the one in `.well-known` files.
- `lib/platform.test.ts`, `lib/native-share.test.ts` (extend, unit): the right version is picked; the Capacitor version shares only the site's own links.
- `lib/well-known.test.ts` (unit): both files are valid, name only the app's ids, and are served with the right content type; `lib/middleware-matcher.test.ts` and `lib/service-worker.test.ts` (extend).
- `lib/auth-return.test.ts` (extend): the app's return address is accepted only for `/auth/callback` with a safe `next`, for both providers, never an open redirect.
- `lib/ci-checks.test.ts` (extend): CI runs the mobile package's tests (no native builds in CI).

String and colour resources: permission reasons and app name in `content/copy/mobile.ts`; splash and icon colours from tokens through the brand script.

Security checks: the app loads only the site's own host over HTTPS; sign-in happens in the system browser, so the app never sees a Google or Apple password; the app holds no secret (the same anonymous key the site already sends); deep-link files list exact app ids.

**Database change:** none.

**Store readiness notes (for Sunil, before submitting):**

- **Same-day release on both stores:** submit both builds together. In App Store Connect choose "Manually release this version"; in Google Play Console turn on "Managed publishing". Each store then holds its approved build until Sunil presses release, so he releases both on the same day once both are approved. Apple's review usually takes longer, so submit a few days ahead of the planned day.
- **Sign in with Apple (guideline 4.8):** done in Phase 16, offered in both apps.
- **Thin wrapper risk:** Apple can refuse an app that is only a website (guideline 4.2). Native share, the system photo picker and deep links help; push notifications for the bell would help more and can be its own phase.
- **Member content (guideline 1.2):** reports, blocks, auto-hold after reports, the photo check, the contact address (`founder@ai-borne.in`, from `content/contact.ts`) and community rules are in Phases 8, 9 and 13.
- **Account deletion (guideline 5.1.1):** Phases 14 and 15, with Apple's revoke in Phase 16.
- Privacy labels (App Store) and the data safety form (Google Play) are Sunil's to fill, from the privacy page; the session prepares a draft of the answers from the code.

**Extra exit checks:** the app runs in the iOS simulator and an Android emulator on Sunil's Mac, signs in with Google and with Apple, uploads a test photo (listed for removal), shares a link through the system sheet, and the back button closes the viewer.

Ends with the Phase 17 summary.

## Sunil's answers (19 December 2026)

Folded into the phases above; kept here as the record.

1. **Earlier migrations** `20261218200000_captain_review`, `20261218220000_remove_photo` and `20261218230000_harden_definer_search_path` are all applied live, with their post-checks run.
2. **Batch captains are removed;** admins alone handle review, release and removal (Phase 4).
3. **Feed order:** newest posted first, like Instagram (Phase 5).
4. **Like notices in the bell:** yes (Phases 6 and 7).
5. **Auto-hold** after 3 different members report a photo; every photo has three actions, Like (with count), Share and Report (Phases 7, 8 and 9).
6. **Share links** never expire and can be revoked (Phases 10 and 11). Revised on 20 December 2026: family links end 72 hours after they are made, only a batch can be shared, and a photograph is sent as itself (Phase 11).
7. **Contact address** for the rules page and the stores: `founder@ai-borne.in` (Phase 9).
8. **Deleted account:** their photographs go with them (Phases 14 and 15).
9. **Apps:** iPhone and Android released on the same day; Sign in with Apple in its own phase before Capacitor, with a step-by-step guide (Phases 16 and 17).
10. **Developer accounts:** Sunil already has them.

## Sunil's answers (21 December 2026)

1. **Sign in with Apple is deferred:** "Skip apple sign in for now. We'll add it once entire project stabilises." (Phase 16.)
2. **The iPhone and Android apps are deferred:** "we'll convert the current web app into apple/ android app, once current web app stabilises." (Phase 17.)

## Decisions waiting on Sunil

1. **Landing photographs** (Phase 0): which ones, and consent from recognisable people in his own photos.
2. **Inflated numbers** on the landing page stay out. The counts can only show the database's figures (Phase 12 and 13 tests enforce it); any change to that is a new decision and a new phase.

## Phase summary template

Every phase ends with this summary in its PR description and in its report to Sunil. It is checked against all the rules before the next phase starts; a summary with any open item sends the phase back, not forward.

```markdown
## Phase N summary: <name>

### What changed
- <one line per change a user would notice>

### Tech debt incurred
| Debt | Why it appeared | Exact fix applied | Proof it is fixed |
| --- | --- | --- | --- |
| <e.g. copy.ts grew past 300 lines> | <new upload text> | <split into copy/upload.ts> | <guard test passes> |
("None" only if truly none. Nothing may be left for later.)

### Rule check
- TDD: tests written first: <list of new test files>
- MVVM: logic in view-models/lib only: yes/no
- SOLID / DRY / SSOT: <any new constant or token, and where it lives>
- 300-line limit: largest file <name, lines>; SRP exceptions: <none, or file + reason comment>
- No hardcoded strings or colours: guard test passes
- Security: <checks done for this phase, pnpm audit result>

### Database
- Migration: <none, or file name>; applied to live: <no / yes, date>; rollback tested on PGlite: yes/no

### Results
- pnpm lint: pass
- pnpm typecheck: pass
- pnpm test: <core N> + <web N> passing, 0 failing, 0 skipped
- pnpm --filter web build: pass
- pnpm audit --audit-level=moderate: pass
- GitHub CI on the PR: green

### For Sunil to test on localhost
1. <step>
2. <step>
Test photos to remove afterwards: <list or none>
```
