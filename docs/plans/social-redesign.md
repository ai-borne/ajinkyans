# Ajinkyans "modern social app" redesign: phase plan

2026-12-19 · written from `main` at `1eb4e01` (Phase 8, dark mode and Inter, merged as PR #30). Plan only: no app code, no Supabase change, nothing deployed.

## How this plan works

The redesign runs as 16 phases (0 to 15). Each phase is one fresh coding session, one branch (`feature/social-pN-<name>`) and one pull request. A phase ends with a green build, every test passing and the phase summary (template at the end) before the next one starts. Merging is Sunil's tap.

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
- **No new dependency without Sunil's yes.** Phases 1 to 14 need none (sheets are built on the native `<dialog>` element, icons come from `lucide-react`, already installed). Phase 15 needs Capacitor, on his yes.
- **Fresh session per phase.** Never reuse a session across phases.

### How database changes work

Phases 4, 5, 7, 9, 11 and 13 are database phases. Each one holds exactly one migration and the smallest app change that must ship with it, so it can be applied, checked and rolled back on its own.

Every database phase ships four files and one test:

1. `supabase/migrations/<stamp>_<name>.sql`: the change, safe to run twice, with a header that says what it changes, what it does not touch, and the apply order.
2. `supabase/rollbacks/<stamp>_<name>.down.sql`: the undo. That folder is not a migrations folder, so the CLI never runs it.
3. `supabase/checks/<stamp>_<name>.pre.sql`: read-only checks to run before applying. Rows with `ok` must all be true; rows marked KEEP (row counts, rule fingerprints) are kept to compare afterwards.
4. `supabase/checks/<stamp>_<name>.post.sql`: read-only checks after applying, including the same KEEP rows.
5. `packages/core/src/<name>.integration.test.ts`: on PGlite, applies every earlier migration, then this one, checks the new rules for each kind of member (signed out, pending, vouched member, uploader, batch captain, admin), then runs the rollback and checks the old behaviour is back.

New `security definer` functions use `set search_path = ''`, name every table with its schema, revoke from `public` and `anon` and grant only to the roles that need them. `packages/core/src/definer-search-path-guard.integration.test.ts` must cover each new one. Types go in `packages/core/src/database.ts` and `packages/core/src/database-functions.ts`.

**Applying is Sunil's step, by hand, only on his yes:** run the pre-check in the Supabase SQL editor, apply the migration, run the post-check, compare the KEEP rows. The session never runs SQL against the live database and never reads `.dev.vars`. A phase whose app code needs the new database is merged only after Sunil has applied it. To undo: roll the app back first, then run the rollback file.

### Before Phase 1: the database must be in a known state

Three earlier drafts are merged into `main`, but whether each was applied to the live database is not recorded: `20261218200000_captain_review.sql`, `20261218220000_remove_photo.sql` (PR #26) and `20261218230000_harden_definer_search_path.sql` (PR #27). Phases 4, 7 and 13 replace functions those files define. Before Phase 4 starts, Sunil runs the existing pre-checks for #26 and #27 (`supabase/checks/`) and tells the session which are applied. Phase 4's pre-check fails if they are not.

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
| Likes, reports, blocks | None. | — |
| Landing | Words and a sign-in button (Google through Supabase, behind Turnstile). No photographs, no numbers. | `app/(public)/page.tsx`, `lib/home-screen.ts`, `view-models/use-login.ts` |
| Safe areas | Only the tab bar pads for the home indicator; the viewport does not set `viewport-fit=cover`. | `components/bottom-tabs.tsx`, `lib/site-metadata.ts` |
| Mobile | `README.md` says `apps/mobile` is reserved for Expo and "Do not add a WebView wrapper". Sunil's decision 10 (Capacitor) replaces that; Phase 15 changes the README on his yes. | `README.md` |

Files already close to 300 lines that phases below will touch, and so must split first: `components/photograph-gallery.test.tsx` (295), `lib/member-nav.test.ts` (259), `components/archive-browser.test.tsx` (257), `lib/upload-selection.test.ts` (258).

## Phase order at a glance

| # | Phase | Database | Depends on |
| --- | --- | --- | --- |
| 0 | Landing photo options for Sunil (research, docs only) | none | — |
| 1 | App shell: four tabs, header with avatar and bell, bottom sheets, safe areas, upload moves to Me | none | — |
| 2 | Edge-to-edge square grid; details move into the viewer | none | 1 |
| 3 | Share sheet for what exists today | none | 1 |
| 4 | Held photos: uploader and admins only | **yes** | 1 |
| 5 | Likes: table and counts | **yes** | 4 |
| 6 | Likes on screen | none | 5 applied, 2 |
| 7 | Reports and blocks: tables and rules | **yes** | 4 |
| 8 | Report, block and the admins' review queue on screen | none | 7 applied, 3 |
| 9 | Share links for one photograph or one album | **yes** | 7 |
| 10 | Family view and the share sheet's family links | none | 9 applied, 3 |
| 11 | Public counts for the landing page | **yes** | — |
| 12 | Landing page: photographs, real counts, Google sign-in | none | 0 chosen, 11 applied |
| 13 | Account deletion: database | **yes** | 5, 7, 9 |
| 14 | Account deletion in Settings | none | 13 applied |
| 15 | Capacitor readiness (iPhone and Android) | none | 1 to 14 |

UI phases come first where they need no database (1 to 3), so the app feels new early. Each database phase sits right before the screen phase that uses it. Reports, blocks and account deletion all land before Capacitor, because the App Store requires them.

## Phase 0: Landing photo options (research, no app code)

**Goal:** give Sunil a short list of school and fort photographs he may legally use on the public landing page, beside his own, and record his choice. Sunil's decision 6.

**Branch:** `feature/social-p0-landing-photo-options`. Docs only.

Steps:

1. Search Wikimedia Commons (the Commons API's `imageinfo` with `extmetadata`, read-only) for Sainik School Satara and Ajinkyatara fort. Keep only files whose licence is CC0, Public Domain, CC BY or CC BY-SA (any version). Drop anything marked NC, ND, "fair use", "all rights reserved", or with no licence. No other website is used as a source, and nothing is copied from a site that does not state a reuse licence.
2. For each candidate, record: Commons file page, author, licence name, licence link, original size, the exact credit line the licence asks for, and whether it shows identifiable people.
3. Present the options to Sunil as a private review page (thumbnails, licence and credit under each) and in `docs/landing-photos/options.md`. He picks, or picks none.
4. Sunil's own school photos: he sends the ones he wants. For each, he confirms he took it or has the right to publish it, and that recognisable people in it are fine with a public page. Group shots, buildings and parades without close faces are recommended, because the landing page is public and indexable.
5. Record the choice in `docs/landing-photos/choices.md` (file, source, licence, credit line). No image goes into `public/` in this phase; Phase 12 does that.

**Tests to write first:** none run in this phase (no code). Phase 12's tests enforce the licence rules on whatever is chosen.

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
- `lib/member-nav.ts`: `memberTabs` returns Feed (`/archive`, kept so no link breaks), Batch (`/batch/<year>`), Me (`/me`), Settings (`/settings`). The Add tab goes. Batch is current on any `/batch/…` path. `memberNav` (the Menu) is replaced by `settingsSections` (new, `lib/settings-sections.ts`): Profile, Appearance, Account, and for those allowed, Directory (only while vouching is on), Review and Captains (admins; Review also for captains while captain review is on, until Phase 4).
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
- `components/photograph-gallery.tsx`, `components/archive-tile.tsx`: full-bleed squares, `object-cover` thumbnail, no caption under tiles, held badge stays (icon plus words for screen readers). Year headings stay as slim section labels on Feed and Batch (Sunil can drop them later). `components/archive-caption.tsx` is no longer used on tiles.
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

**Goal:** one Share button on every screen (viewer, Feed, Batch, Me) opens one Share sheet. The family-link buttons leave the archive page and live in that sheet. Per-photo and per-album family links arrive in Phase 10; this phase moves what exists.

**Branch:** `feature/social-p3-share-sheet`.

Files to touch

- `lib/share-targets.ts` (new, pure): for a context (one photograph, a batch, my photographs, the archive) and the member's role, the list of options. Today: "Copy link for members" (the members-only page: `/photo/<id>`, `/batch/<year>` or `/archive`), "Share family link" (the existing whole-archive link), "Tell your batch on WhatsApp" (batch context, through `lib/whatsapp-share.ts`).
- `lib/native-share.ts` (new): one small interface (`share`, `copy`) with the web version (Web Share API, then clipboard). Phase 15 adds the Capacitor version behind the same interface.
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

## Phase 4: Held photos only for the uploader and admins (database)

**Goal:** Sunil's decision 1. A photograph waiting for review is seen only by its uploader and admins; everyone else sees it once it is cleared. Today batch captains also see held photos, and captain release sits behind the `captain_review` flag. With captains no longer seeing held photos, captain review has nothing to act on, so it retires: only admins release.

**Branch:** `feature/social-p4-held-visibility`.

Files to touch

- Migration `supabase/migrations/<stamp>_held_photos_uploader_and_admins.sql`:
  - `can_read_photo` becomes `(p_uploader uuid, p_status moderation_status, p_deleted timestamptz)`: not deleted, caller vouched, and clear, or the caller is the uploader, or the caller is an admin. The captain clause goes. The policy `photos_select` and `search_photos` are recreated to call the new signature, otherwise unchanged.
  - `held_photos()` lists for admins only.
  - `guard_photo_release` allows only admins to set a held photo clear; `captain_review_enabled()` and the `captain_review` row in `app_flags` are dropped.
  - Removal (`can_moderate_photo`, `remove_photo`) is unchanged: captains may still remove clear photos of their batch.
- App, shipped in the same PR because it must match the database: remove `fetchCaptainReview` and `packages/core/src/captain-review.ts`, `lib/captain-review.ts`, `content/reviewers.ts`, `captainReview` in `lib/viewer.ts`, the Review section for captains in `lib/settings-sections.ts`, and the flag wording; `copy.photo.waiting` becomes "Only you and the admins can see this photograph until an admin approves it."; `lib/member-route.ts` `reviewPath` becomes admin-only.
- Types in `packages/core/src/database.ts` and `database-functions.ts`.

Tests to write first

- `packages/core/src/held-visibility.integration.test.ts` (integration, PGlite): for a held photo, the uploader and an admin see it through the table, `search_photos` and (admin) `held_photos`; the captain of its batch, the captain of the uploader's year and another member do not, by any of the three; a clear photo is seen by every vouched member; a captain cannot release a held photo even by a direct update; an admin can; the rollback restores the old rule exactly (captains see, flag back, guard back).
- `packages/core/src/captain-review.integration.test.ts` and `lib/captain-review*.test.ts`: deleted with the code they test, and the deletion is listed in the summary.
- `lib/member-route.test.ts` (extend): Review is admin-only.
- `app/(member)/review/page.test.tsx` (extend): a captain is sent to the Feed.
- `content/copy.test.ts` (extend): the new waiting sentence.
- `packages/core/src/definer-search-path-guard.integration.test.ts` (extend): still passes with the replaced functions.

String and colour resources: the waiting and review sentences in `content/copy/photo.ts` and `content/copy/review.ts`. No colours.

Security checks

- One visibility rule (`can_read_photo`) still drives the table, the search and the image route (`app/api/v1/photos/[id]/image/[variant]/route.ts` reads the row through the member's own session), so nothing can disagree.
- The family link and share links only ever list clear photos (`glance_photos` unchanged).
- The pre-check lists every captain and how many held photos each could see before, so Sunil knows who loses sight of what.

Database change

- Migration: as above. Rollback: `supabase/rollbacks/<stamp>_held_photos_uploader_and_admins.down.sql` restores the old `can_read_photo` signature and body, the old policy and `search_photos`, `held_photos`, the flag function, the flag row with its value from before (the pre-check prints it), and the old guard.
- Pre-check: PR #26 and #27 migrations are applied; the current `can_read_photo` matches the known fingerprint; KEEP: count of held photos, count of captains, the flag's value.
- Post-check: the new function and policy fingerprints; no captain-only path left in `held_photos`; KEEP rows unchanged.
- Order: Sunil applies the migration, runs the post-check, then merges and deploys. Undo: roll the app back, then run the rollback.

**Extra exit checks:** signed in as a non-admin captain on localhost, a held test photo is not visible in Feed, Batch, or at its address; the uploader sees it in Me with the waiting badge.

Ends with the Phase 4 summary.

## Phase 5: Likes, table and counts (database)

**Goal:** Sunil's decisions 2 and 3: members can like a photograph and see how many likes it has. No comments.

**Branch:** `feature/social-p5-likes-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_photo_likes.sql`:
  - `photo_likes (photo_id → photos on delete cascade, profile_id → profiles on delete cascade, created_at, primary key (photo_id, profile_id))`, index on `photo_id`, row security on and forced.
  - Rules: a member reads only their own like rows; inserts only their own like, only while vouched, only on a photo they can read that is clear; deletes only their own. No updates.
  - `photo_like_summary(p_photo_ids uuid[])` (security definer, `search_path = ''`): for at most 48 ids (the page size), returns `photo_id, like_count, liked_by_me` only for photos the caller can read (it calls `public.can_read_photo`). Who liked is never returned. Granted to `authenticated` only.
- `packages/core/src/likes.ts` (new): `fetchLikeSummary`, `likePhoto`, `unlikePhoto`; types in `database.ts`.

Tests to write first

- `packages/core/src/photo-likes.integration.test.ts` (integration, PGlite): a member likes a clear photo once (a second like is a no-op, not an error), unlikes it; cannot like a held photo, a removed photo, or as a pending member; cannot read or delete another member's like; the summary counts correctly, says `liked_by_me`, returns nothing for a photo the caller cannot read, refuses more than 48 ids; removing a photo or a profile removes its likes; the rollback drops everything and leaves `photos` untouched.
- `packages/core/src/likes.test.ts` (unit): the calls send exactly the expected arguments and turn errors into a typed failure.
- `definer-search-path-guard.integration.test.ts` (extend): covers `photo_like_summary`.

String and colour resources: none (no screen yet).

Security checks: no list of likers is reachable by anyone; counts only for readable photos; the 48-id cap stops one call from counting the whole archive; nothing is granted to `anon`.

Database change

- Rollback: drop the function, then the table.
- Pre-check: Phase 4 is applied (fingerprint of `can_read_photo`); `photo_likes` does not exist. KEEP: photo count.
- Post-check: table, rules and grants as written; KEEP unchanged; `photo_likes` empty.
- Order: apply on Sunil's yes; merging this phase changes nothing on screen, so it can merge before or after.

**Extra exit checks:** none beyond the standard ones.

Ends with the Phase 5 summary.

## Phase 6: Likes on screen

**Goal:** a heart and a count in the viewer and on the photo page; double-tap the photo to like it.

**Branch:** `feature/social-p6-likes-ui`. Needs Phase 5 applied.

Files to touch

- `view-models/use-likes.ts` (new): reads summaries for the photographs on screen in one call per page, likes and unlikes with an instant change on screen that is undone if the server refuses.
- `components/like-button.tsx` (new): heart, `aria-pressed`, count text, at least 44 px.
- `lib/viewer-gestures.ts` and `view-models/use-viewer-gestures.ts`: a double tap (pure timing and distance rules) likes; it never unlikes.
- `components/archive-lightbox.tsx`, `app/(member)/photo/[id]/page.tsx`: the like button. Held photos show no button. The family view shows no likes.

Tests to write first

- `view-models/use-likes.test.tsx` (hook): one summary call per page; like then server error puts the count back and shows the copy's message; rapid taps send one request at a time.
- `lib/viewer-gestures.test.ts` (extend): double tap within the time and distance limits counts; two slow taps do not; a pinch is never a double tap.
- `components/like-button.test.tsx` (screen): name and pressed state from copy, count wording ("1 like", "12 likes"), axe passes.
- `components/archive-lightbox.test.tsx` (screen, extend): no like button on a held photo.

String and colour resources: `content/copy/likes.ts` (like, unlike, count wording, failure). The heart's "liked" colour is a role token with its contrast pairs, on light, dark and the viewer.

Security checks: the client sends only a photo id; the server rules decide. The like button never reveals who liked.

**Database change:** none.

**Extra exit checks:** Sunil likes a photo on localhost, reloads, and the like and count are still there.

Ends with the Phase 6 summary.

## Phase 7: Reports and blocks, tables and rules (database)

**Goal:** the database side of Sunil's decision 10: a report on any photo goes to admins only; members can block another member. The App Store requires both for apps with member content.

**Branch:** `feature/social-p7-reports-blocks-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_reports_and_blocks.sql`:
  - `report_reason` enum (not from the school, offensive, privacy, other); `photo_reports (id, photo_id, reporter_id, reason, note ≤ 200 characters, created_at, resolved_at, resolved_by, resolution keep or remove)`, one open report per member per photo.
  - Rules: a vouched member files a report on a photo they can read; only admins read reports; no member updates or deletes. A daily cap per member (value in `packages/core/src/constants.ts`, checked against the SQL by a test).
  - `resolve_photo_report(p_report_id uuid, p_remove boolean)` (security definer, `search_path = ''`, admin only): marks every open report on that photo resolved and, when removing, calls `public.remove_photo`.
  - A trigger adds a `photo_report` notice for each admin when a photo gets its first open report (no reporter name in the notice).
  - `member_blocks (blocker_id, blocked_id, created_at)`, not self, rules: own rows only.
  - `can_read_photo` adds: not uploaded by someone the caller has blocked. Tag notices from a blocked member are hidden by the `notifications` select rule.
- App change shipped with it, so the database can go first: `components/notification-list.tsx` and `lib/notice-kinds.ts` (new) show only notice kinds the app knows, so a `photo_report` notice is never shown with the "tagged" wording before Phase 8.
- `packages/core/src/reports.ts`, `packages/core/src/blocks.ts` (new) and types.

Tests to write first

- `packages/core/src/reports-blocks.integration.test.ts` (integration, PGlite): report once, a second report on the same photo is refused, the cap holds; a member cannot read any report, an admin can; non-admins cannot resolve; resolve-remove removes the photo and closes all its reports; resolve-keep leaves it; admins get one notice per photo, not per report; blocking hides the blocked member's photos from the blocker in the table, the search and the image route's read, but not from anyone else; unblocking restores; a member cannot see who blocked them; the rollback restores Phase 4's `can_read_photo` and drops the rest.
- `lib/notice-kinds.test.ts` (unit): unknown kinds are skipped; `photo_tag` still shows.
- `definer-search-path-guard.integration.test.ts` (extend).

String and colour resources: none on screen yet; reason labels go in `content/copy/report.ts` in Phase 8.

Security checks: reporters are never shown to anyone but admins; the admin notice holds a photo id, not the reporter; the cap and the one-report rule stop flooding; blocks are private to the blocker.

Database change

- Rollback: drop the trigger, functions and tables; restore Phase 4's `can_read_photo` and the old `notifications` select rule.
- Pre-check: Phase 4 applied; KEEP: photo and notification counts; the current `can_read_photo` fingerprint.
- Post-check: fingerprints, grants, KEEP unchanged.
- Order: merge the notice-kind filter (in this PR) and deploy it, then Sunil applies the migration.

**Decision before this phase starts (Sunil):** should a photo go back to held automatically after a number of different members report it (for example 3), until an admin looks? Recommended: yes, with the number in one constant. If he says no, the migration leaves it out.

**Extra exit checks:** none beyond the standard ones.

Ends with the Phase 7 summary.

## Phase 8: Report, block and review on screen

**Goal:** a Report button on every photo, Block on every uploader, and one Review screen where admins handle held photos and reports. Community rules, privacy and contact pages, which the App Store also asks for.

**Branch:** `feature/social-p8-report-block-ui`. Needs Phase 7 applied.

Files to touch

- `components/photo-more-sheet.tsx` (new): from the viewer's "More" button: Share, Report photo, Block <name> (not shown on your own photos).
- `components/report-sheet.tsx` and `view-models/use-report.ts` (new): pick a reason, optional note, send, thank-you message.
- `components/block-sheet.tsx` and `view-models/use-block.ts` (new): confirm, then the Feed refreshes without their photos.
- Settings: "Blocked members" with Unblock (`components/blocked-list.tsx`, new).
- `app/(member)/review/page.tsx`, `components/review-list.tsx`, `view-models/use-review.ts`: two parts, Held photos and Reports (photo, reasons and counts, Keep or Remove). `components/notification-list.tsx` shows `photo_report` notices to admins, linking to Review.
- `app/(public)/rules/page.tsx`, `app/(public)/privacy/page.tsx` (new), linked from the footer and Settings, and a contact line in Settings. Words are Sunil's to approve.
- Split `view-models/use-review.ts` if it passes 150 lines, so Held and Reports each have one view-model.

Tests to write first

- `view-models/use-report.test.tsx` and `view-models/use-block.test.tsx` (hooks): success, refusal (already reported, daily cap) with copy's message, busy state.
- `components/report-sheet.test.tsx`, `components/block-sheet.test.tsx`, `components/photo-more-sheet.test.tsx` (screens): options and reasons from copy, own photo hides Block, axe passes.
- `components/review-list.test.tsx` (screen): reports listed for admins, Keep and Remove call the view-model, axe passes.
- `app/(public)/rules/page.test.tsx` (screen): words from copy, axe passes.
- `lib/public-pages-boundary.test.ts` (extend): rules and privacy pages send no member code.

String and colour resources: `content/copy/report.ts`, `content/copy/block.ts`, `content/copy/rules.ts`, `content/copy/privacy.ts`; review words in `content/copy/review.ts`. Contact address held once (Sunil's choice, in `content/copy/common.ts` or a public environment value).

Security checks: every action goes through the Phase 7 rules; the screen never shows a reporter's name; Remove asks for confirmation; the rules and privacy pages are static and public.

**Database change:** none.

**Extra exit checks:** on localhost a second account reports a test photo, the admin sees the notice, opens Review and keeps it; blocking hides that member's photos for the blocker only.

Ends with the Phase 8 summary.

## Phase 9: Share links for one photograph or one album (database)

**Goal:** the database side of "share any photo or album from any screen" (decision 4) with "Shared by <name>, Batch of <year>" (decision 8). Each member's link is their own, so the family view can say who shared it, and each can be revoked.

**Branch:** `feature/social-p9-share-links-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_share_links.sql`:
  - `share_kind` enum: `photo`, `batch`, `member` (the sharer's own photographs), `archive`.
  - `share_links (id, token_hash unique 64 hex, created_by → profiles, kind, photo_id, batch_year, created_at, revoked_at)` with checks that each kind has exactly its own target; one live link per member and target. Row security on and forced; no grant to `anon` or `authenticated` (like `archive_glance`), so only the server's service role reads it.
  - `shared_photos(p_token_hash, cursor…, p_limit)` (security definer, `search_path = ''`, service role only): clear, not removed photos of that link's target, nothing if the link is revoked or the sharer is no longer a member.
  - `share_link_header(p_token_hash)`: the sharer's username and pass-out year, the kind and the batch year. Nothing else about the sharer.
  - Guesses reuse `glance_guesses` and its limits.
- `packages/core/src/share-token.ts` (new): the token code from `glance-token.ts`, generalised to any subject, so one implementation serves both (DRY); `glance-token.ts` then calls it.
- `packages/core/src/share-links.ts` (new) and types.

Tests to write first

- `packages/core/src/share-links.integration.test.ts` (integration, PGlite): each kind lists exactly its photos, never a held or removed one; a revoked link lists nothing; a sharer who is no longer vouched lists nothing; the header returns only name, year, kind and batch; `anon` and `authenticated` cannot read the table or call the functions; one live link per member and target; the rollback drops everything.
- `packages/core/src/share-token.test.ts` (unit): tokens are 43 URL-safe characters, derived the same way twice, different per link, and the stored value is only the hash; glance tokens are unchanged (existing `glance-token.test.ts` stays green).

String and colour resources: none.

Security checks: only hashes are stored; tokens have 256 bits; lookups are rate-limited per hashed address; the family side can never reach a held or removed photograph; the sharer's school number is never returned.

Database change

- Rollback: drop functions, table, enum.
- Pre-check: Phase 7 applied; KEEP: photo count, `archive_glance` row present.
- Post-check: grants exactly as written; KEEP unchanged.

**Decisions before this phase starts (Sunil):** do share links expire (recommended: no expiry, revocable in Settings, admins can revoke any)? Is "album" a batch, my photographs and the whole archive, as above? Does the old whole-archive family link (`/g/…`) keep working after Phase 10 (recommended: yes until he says retire it)?

**Extra exit checks:** none beyond the standard ones.

Ends with the Phase 9 summary.

## Phase 10: Family view and family links in the share sheet

**Goal:** a family member opening a shared link sees the photographs in the square grid, "Shared by Ravi, Batch of 1998" at the top, and "Are you an alumnus? Join" at the end. The share sheet makes these links for the photo, the batch, my photographs or the archive.

**Branch:** `feature/social-p10-family-view`. Needs Phase 9 applied.

Files to touch

- `app/s/[token]/route.ts` (new): checks the token (rate-limited), sets a private, http-only cookie holding the link's hash, redirects to `/shared`, `no-referrer`, `noindex`; the same pattern as `app/g/[token]/route.ts`.
- `app/shared/page.tsx` and `app/shared/layout.tsx` (new), `view-models/use-shared.ts` (new), reusing `components/photograph-gallery.tsx`: the header line, the grid, the viewer with the details sheet (names only, no school numbers, no likes, no report), and the Join line linking to `/`.
- `app/api/v1/shared/photos/route.ts` and `app/api/v1/shared/photos/[id]/image/[variant]/route.ts` (new): service role, `thumb` and `display` only, the photo must belong to the cookie's link; same headers as the glance image route. `lib/glance-image.ts` is generalised so both image routes share it.
- `middleware.ts` matcher, `lib/private-paths.ts`, `public/sw.js` test list: the new paths.
- `app/api/v1/shares/route.ts` (new): a member asks for a link for a target; the server checks with the member's own session that they can see it and that it is clear, then makes or reuses the link with the service role. `app/api/v1/shares/[id]/revoke/route.ts` (new): own links, or any for admins.
- `lib/share-targets.ts`: "Share with family" for every context. Settings: "Shared links" with Revoke.
- `app/glance/page.tsx`: the old link's page uses the same family view (its header says "Shared by" the link's maker).

Tests to write first

- `lib/shared-header.test.ts` (unit): "Shared by <name>, Batch of <year>" from copy; a missing year leaves the batch part out.
- `lib/share-route.test.ts` (integration, fake Supabase): signed out gets 401; a held, removed or unreadable photo gets 404; a second request returns the same link; revoke works for the owner and admins only.
- `lib/shared-image-route.test.ts` (integration): no cookie 401; a photo outside the link 404; `master` refused; headers `private`, `nosniff`, `ETag`.
- `app/shared/page.test.tsx` (screen): header line, grid, Join line from copy, axe passes.
- `lib/service-worker.test.ts` (extend): nothing under `/shared`, `/s/` or `/api/v1/shared` is ever cached.
- `lib/middleware-matcher.test.ts` (extend).

String and colour resources: `content/copy/shared.ts` (header line, Join line, revoke words); share sheet option names in `content/copy/share.ts`.

Security checks: the token never sits in a page address after the first redirect, is never logged and never stored in plain; family visitors get no member session and no original file; the family view shows no school numbers; revoking takes effect on the next request.

**Database change:** none.

**Extra exit checks:** Sunil shares a test photo from the viewer, opens the link in a private window, sees the header and the Join line, revokes it, reloads, and the photos are gone.

Ends with the Phase 10 summary.

## Phase 11: Public counts (database)

**Goal:** Sunil's decision 7: real counts of alumni and batches for the landing page, with no per-person data and no way to show anything but the real figures.

**Branch:** `feature/social-p11-public-counts-db`.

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

Ends with the Phase 11 summary.

## Phase 12: Landing page (photographs, real counts, Google sign-in)

**Goal:** the first screen a visitor sees: Sunil's chosen photographs with their credits, the real number of alumni and batches, and one "Continue with Google" button (decision 9). Apple sign-in comes after MVP.

**Branch:** `feature/social-p12-landing`. Needs Phase 0's choice and Phase 11 applied.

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

Ends with the Phase 12 summary.

## Phase 13: Account deletion (database)

**Goal:** a member can delete their own account from the app, which both stores require for apps where people create accounts. Today several tables point at `profiles` without a rule for what happens when a profile goes, so deletion would be refused.

**Branch:** `feature/social-p13-account-deletion-db`.

Files to touch

- Migration `supabase/migrations/<stamp>_account_deletion.sql`, one rule per reference, following Sunil's decision below:
  - `photos.uploader_id`: cascade (the member's photographs go), the recommended default.
  - `photos.deleted_by`, `photo_tags.created_by`, `notifications.actor_id`, `vouches.vouched_by`, `batch_captains.appointed_by`: set to empty (columns made nullable where needed).
  - `batch_captains.profile_id`: cascade (captaincy ends).
  - `photo_likes`, `photo_reports.reporter_id`, `member_blocks`, `share_links`: cascade (already, from Phases 5, 7 and 9).
  - `archive_glance.created_by`: the last admin cannot delete their account; if the link's maker leaves, the row moves to another admin (the old family link then stops working, which the screen warns about).
  - `account_deletion_preview()` (security invoker): how many photographs, likes and links will go, for the confirm screen.
- `packages/core/src/account-deletion.ts` (new).

Tests to write first

- `packages/core/src/account-deletion.integration.test.ts` (integration, PGlite): deleting the auth user removes the profile and everything that cascades; other members' rows survive with an empty pointer; the last admin is refused; the preview counts match; the rollback restores every old reference and refuses to run if empty pointers now exist (it says so instead of half-running).

String and colour resources: none.

Security checks: nothing here can delete another member; the preview runs as the member; R2 files are handled in Phase 14 by the server, never by the browser.

Database change: rollback as above. Pre-check: every reference to `profiles` listed with its current rule (KEEP); counts of rows that would become empty. Post-check: the new rules exactly as written.

**Decision before this phase starts (Sunil):** when a member deletes their account, do their photographs leave the archive (recommended, and simplest for the stores), or stay with "an alumnus" as uploader?

**Extra exit checks:** none beyond the standard ones.

Ends with the Phase 13 summary.

## Phase 14: Account deletion in Settings

**Goal:** Settings, Account, "Delete my account": a sheet that says what will go, asks the member to type their school number, checks Turnstile, deletes, and signs out.

**Branch:** `feature/social-p14-account-deletion-ui`. Needs Phase 13 applied.

Files to touch

- `app/api/v1/account/delete/route.ts` (new): checks the session, Turnstile and the typed school number; lists the member's photograph keys with their session; deletes each photo's files from R2 (`thumb`, `display`, `master`, any repair marker) through `lib/r2.ts`; then deletes the auth user with the service role, which cascades; clears the cookies.
- `view-models/use-delete-account.ts`, `components/delete-account-sheet.tsx` (new).
- `content/copy/settings.ts`: the warning, the counts sentence, the confirm words.

Tests to write first

- `lib/account-delete-route.test.ts` (integration, fake Supabase and R2): signed out 401; wrong school number 400; failed Turnstile 403; files deleted before the user; a storage failure stops before the user is deleted and says so; success signs out.
- `view-models/use-delete-account.test.tsx` (hook) and `components/delete-account-sheet.test.tsx` (screen): the button stays disabled until the number matches; counts shown; axe passes.

String and colour resources: as above; the destructive button uses the existing error and action tokens.

Security checks: only the signed-in member's own account and files; storage keys built from photo ids, never from the request; the service role key never leaves the server; Turnstile stops scripted deletion.

**Database change:** none.

**Extra exit checks:** a throwaway Google account on localhost uploads one photo, deletes itself, and the photo's files are gone from R2 (Sunil checks the bucket).

Ends with the Phase 14 summary.

## Phase 15: Capacitor readiness (iPhone and Android)

**Goal:** Sunil's decision 10: the same app on iPhone and Android, wrapped with Capacitor. This phase makes the wrapper and the small web changes it needs; store submission is a separate step on Sunil's yes.

**Branch:** `feature/social-p15-capacitor`. Needs Sunil's yes for the new dependencies (`@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`, `@capacitor/app`, `@capacitor/browser`, `@capacitor/share`, `@capacitor/status-bar`, `@capacitor/splash-screen`), and Xcode and Android Studio on the Mac.

What changes

- `apps/mobile/` (new workspace package): `capacitor.config.ts` loads the live site (`server.url` on `https://ajinkyans.com`), because the app is drawn on the server and cannot be bundled as static files. Navigation stays on the site's own host; everything else opens outside the app. `ios/` and `android/` native projects; icons and splash from `apps/web/scripts/brand-images.ts`.
- Sign-in: Google refuses sign-in inside an embedded web view, so the app opens Google in the system browser (`@capacitor/browser`), and the return comes back through a universal link (iOS) or app link (Android) to `/auth/callback` inside the app. `public/.well-known/apple-app-site-association` and `public/.well-known/assetlinks.json` (new, with the middleware and service worker rules updated). The Supabase redirect list gains the app's return address (Sunil's step in the Supabase dashboard).
- `lib/native-share.ts`: the Capacitor version behind the Phase 3 interface; `lib/platform.ts` (new) picks it.
- Status bar and safe areas: Phase 1's tokens already pad for notches and the home indicator; the status bar follows the theme.
- The Android back button already closes sheets and the viewer, because both use browser history.
- Photo picking uses the existing file input, which opens the system photo picker; `Info.plist` gets the photo-library and camera reasons (words from content), Android needs no storage permission for the picker.
- `README.md`: the "Do not add a WebView wrapper" and Expo lines are replaced with the Capacitor setup, on Sunil's yes.

What stays web

- Every screen, the server, the database, the row rules, uploads and image delivery, Turnstile, the family links and the landing page. The app is the website in a native frame; a fix to the site reaches the app without a store update.
- The service worker stays web-only (it is skipped inside the app).
- Family links always open in a browser, never require the app.

Tests to write first

- `apps/mobile/capacitor-config.test.ts` (unit): the URL is `https://` on the site's host; navigation is limited to that host; no cleartext, no debugging in a release build.
- `lib/platform.test.ts`, `lib/native-share.test.ts` (extend, unit): the right version is picked; the Capacitor version shares only the site's own links.
- `lib/well-known.test.ts` (unit): both files are valid, name only the app's ids, and are served with the right content type; `lib/middleware-matcher.test.ts` and `lib/service-worker.test.ts` (extend).
- `lib/auth-return.test.ts` (unit): the app's return address is accepted only for `/auth/callback` with a safe `next`, never an open redirect.
- `lib/ci-checks.test.ts` (extend): CI runs the mobile package's tests (no native builds in CI).

String and colour resources: permission reasons and app name in `content/copy/mobile.ts`; splash and icon colours from tokens through the brand script.

Security checks: the app loads only the site's own host over HTTPS; sign-in happens in the system browser, so the app never sees the Google password; the app holds no secret (the same anonymous key the site already sends); deep-link files list exact app ids.

**Database change:** none.

**Store readiness notes (for Sunil, before submitting):**

- **Sign in with Apple:** Apple asks apps that offer Google sign-in to also offer an equivalent private sign-in option (App Store guideline 4.8). With Google only, the iPhone app is likely to be refused. Options: add Apple sign-in before the iOS submission, or ship Android first and iOS after Apple sign-in.
- **Thin wrapper risk:** Apple can refuse an app that is only a website (guideline 4.2). Native share, the system photo picker and deep links help; push notifications for the bell would help more and can be its own phase.
- **Member content (guideline 1.2):** reports, blocks, the photo check, published contact details and community rules are in Phases 7, 8 and 12.
- **Account deletion (guideline 5.1.1):** Phases 13 and 14.
- Store accounts (Apple Developer, Google Play Console), privacy labels and Google Play's data safety form are Sunil's to fill, from the privacy page.

**Extra exit checks:** the app runs in the iOS simulator and an Android emulator on Sunil's Mac, signs in with Google, uploads a test photo (listed for removal), shares a link through the system sheet, and the back button closes the viewer.

Ends with the Phase 15 summary.

## Decisions waiting on Sunil

1. **Earlier drafts:** which of `20261218200000_captain_review.sql`, `20261218220000_remove_photo.sql` and `20261218230000_harden_definer_search_path.sql` are applied live (before Phase 4).
2. **Captain review retires** in Phase 4, as a consequence of decision 1 (captains no longer see held photos). Captains can still remove clear photos of their batch.
3. **Feed order:** keep today's order (by when the photo was taken, with year labels), recommended because it needs no database change; or newest posted first, which needs its own small database phase.
4. **Like notices in the bell:** recommended off for MVP.
5. **Auto-hold after reports** (Phase 7): recommended on, after 3 different members report.
6. **Share links** (Phase 9): no expiry and revocable (recommended); "album" means a batch, my photographs or the whole archive; the old `/g/` family link keeps working until he retires it.
7. **Contact address** for Settings, rules and the stores.
8. **Account deletion** (Phase 13): photographs leave with the account (recommended) or stay as "an alumnus".
9. **Apple sign-in and the iOS store** (Phase 15): Apple sign-in before iOS, or Android first.
10. **New dependencies** for Phase 15 (Capacitor) and store accounts.
11. **Landing photographs** (Phase 0): which ones, and consent for recognisable people in his own photos.
12. **Inflated numbers** on the landing page stay out. The counts can only show the database's figures (Phase 11 and 12 tests enforce it); any change to that is a new decision and a new phase.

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
