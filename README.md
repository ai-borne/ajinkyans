# Ajinkyans

Private, school-number archive for alumni of Sainik School Satara. Browsing and uploading stay free. This repository is the Phase 0 web app: Google sign-in, a peer vouch, photograph upload, and batch browsing.

`apps/mobile` is reserved for a later Expo Router + NativeWind app. Do not add a WebView wrapper.

## What you configure

The app runs without these values, but sign-in, vouching, upload, and email stay closed until you add them. Put local values in `apps/web/.dev.vars` (gitignored). The Cloudflare account goes in `apps/web/.env` ([The Cloudflare account](#the-cloudflare-account)). Names are listed in [`.env.example`](.env.example). Never commit secrets.

1. Create a Supabase project in **South Asia (Mumbai), `ap-south-1`**, chosen by its code under "Need a specific region?" (never "Auto"; a project in Sydney made every call about 270 ms slower). Where it lives and how to rebuild it is in [`docs/runbooks/database.md`](docs/runbooks/database.md). Enable the Google provider and set the addresses in that runbook's "Settings that live only in the dashboard".
2. In the Supabase SQL editor, run these files in order: [`20261206120000_schema.sql`](supabase/migrations/20261206120000_schema.sql), [`20261206120100_triggers.sql`](supabase/migrations/20261206120100_triggers.sql), [`20261206120200_membership.sql`](supabase/migrations/20261206120200_membership.sql), [`20261206120300_search.sql`](supabase/migrations/20261206120300_search.sql), [`20261206120400_rls.sql`](supabase/migrations/20261206120400_rls.sql), [`20261206120500_drop_upload_quota.sql`](supabase/migrations/20261206120500_drop_upload_quota.sql).
3. Create two private R2 buckets: `ajinkyans-photos` and `ajinkyans-backups`. Do not enable public access. The Worker reaches the photos bucket only through its binding, `PHOTOS_BUCKET` in `apps/web/cloudflare.config.ts`, and needs no R2 key. Two things outside the Worker do need one, so create two R2 API tokens, each for one bucket: one that can write `ajinkyans-backups` for the weekly backup (GitHub secrets, step 7), and one that can read and write `ajinkyans-photos` for the repair command, kept only in your own `apps/web/.dev.vars` ([Photograph copies](#photograph-copies-and-thumbnails)).
4. Create a Cloudflare Turnstile widget for `ajinkyans.com` only. Store the secret as `TURNSTILE_SECRET`. `TURNSTILE_HOSTNAMES` on the live site is `ajinkyans.com` only, which the deploy command sets.
5. Set `FOUNDER_EMAILS` to the Google addresses that should become admins, comma-separated. Set `IP_HASH_SALT` to a long random string.
6. Add a Resend API key and a verified `RESEND_FROM` address. Tag emails link back to the site and do not attach photographs.
7. Put the direct Postgres URL (not the transaction pooler) in the GitHub secret `SUPABASE_DB_URL`. Also set `BACKUP_PASSPHRASE`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BACKUP_BUCKET`. Use the token for the backups bucket here, not the one for photographs.
8. Proxy `ajinkyans.com` through Cloudflare (orange cloud) so the WAF and DDoS protection sit in front of the Worker. Deploy with `pnpm --filter web deploy:production` (not `deploy`, which is a command of pnpm's own); the first time, follow [`docs/runbooks/first-deploy.md`](docs/runbooks/first-deploy.md). It deploys to [the account you set](#the-cloudflare-account), which must hold the domain and the photos bucket. The Worker never decodes a photograph: the member's own device resizes it, which keeps uploads small. Even so, many requests on the live site use more than the 10 ms of CPU that the Workers Free plan allows, so the site runs on Workers Paid ([results](docs/audits/first-deploy-results.md)).
9. Supabase Free has no automatic backups and pauses after 7 days without traffic. Do not add a keep-alive ping. Move to Supabase Pro when the first paid batch covers $25/month.

Worker secrets for production: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FOUNDER_EMAILS`, `IP_HASH_SALT`, `TURNSTILE_SECRET`, `TURNSTILE_HOSTNAMES`, `TURNSTILE_SITE_KEY`, `RESEND_API_KEY`, `RESEND_FROM`, `SITE_URL`, `GLANCE_TOKEN_SECRET`, `PHOTO_LINK_SECRET`, `SERVER_TIMING`, `SENTRY_DSN`, `APPLE_SIGN_IN`, `APPLE_CLIENT_SECRET`, `ERASE_STRAY_FILES`. `GLANCE_TOKEN_SECRET` is the secret family link tokens are derived with (named for the first kind of link); changing it breaks no link already sent, but live links can then not be shown again to their maker. `PHOTO_LINK_SECRET` signs the short-lived links photographs load by; changing it only makes links already handed out ask the database again. The deploy command sends them all from `apps/web/.dev.vars`, except that `SITE_URL`, `TURNSTILE_HOSTNAMES` and `SERVER_TIMING` get their live values from `apps/web/lib/production-deploy.ts`. Set `SERVER_TIMING` to `on` to send a `Server-Timing` header (step names and durations, never ids) on every response, or to `off` to send none. Set `APPLE_SIGN_IN` to `on` to show the Apple sign-in button; anything else hides it. Set `ERASE_STRAY_FILES` to `on` to let the daily job erase files that belong to no photograph; anything else only counts them. There is no `R2_*` secret in this list: photographs go through the bucket binding. If the Worker already has `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` or `R2_BUCKET_NAME`, delete them from it; nothing reads them.

## Local development

```bash
pnpm install
cp apps/web/.dev.vars.example apps/web/.dev.vars
pnpm dev
```

Nobody can sign in at localhost: neither Supabase, Google nor Turnstile accepts that address (since 30 December 2026). Only the pages for signed-out visitors can be looked at there. The members' pages are checked by the browser tests, which use a made-up backend.

Local development reads and writes the real photos bucket and calls the real AI check, both through your Cloudflare sign-in (`dev: { remote: true }` in `apps/web/cloudflare.config.ts`). Photographs load more slowly there than on the deployed site, because each read passes through a Cloudflare proxy. The browser tests and CI never connect to either.

### The Cloudflare account

The photos bucket, the Worker and the AI check are all reached in one Cloudflare account, and the bucket must already be in it: a binding cannot reach a bucket in another account. Two things decide which account is used, on your computer and in a deploy:

1. **The account id.** Copy `apps/web/.env.example` to `apps/web/.env` and fill in `CLOUDFLARE_ACCOUNT_ID`. Git ignores that file. With the id set, a wrong sign-in is refused instead of quietly using another account.
2. **The sign-in.** It must be able to reach that account. If you use Cloudflare for other things too, give this project its own sign-in, tied to its folder, so the others keep theirs:

```bash
pnpm --filter web exec cf auth create ajinkyans      # opens the browser: choose the account that holds the bucket
pnpm --filter web exec cf auth activate ajinkyans    # ties it to this checkout's apps/web; repeat in each worktree
```

If the server stops with "R2 bucket not found", one of the two is wrong. Do not take `remote` off the bucket to get past it: an upload would then save its row in the real database and its files only on your computer.

## Photograph copies and thumbnails

Every photograph is stored three times under `photos/{id}/`: `thumb.jpg` (about 480 px, for archive tiles), `display.jpg` (1600 px, for the open photograph and the photograph page) and `master.jpg` (4096 px, JPEG at quality 92, `MASTER_JPEG_QUALITY`, the print original). The member's own device makes all three before anything is sent, turned upright and without EXIF, and the original file never leaves it. The sizes, qualities and byte limits are in `packages/core` (`photo-resize.ts`, `constants.ts`), so an Android or iPhone app can reuse them with its own picture tools; the web version is `apps/web/lib/photo-resizer.ts`. A HEIC, which an iPhone takes, is opened by the browser where it can (Safari). Elsewhere the app fetches a decoder of its own, about 1.5 MB, the first time one is chosen; it runs in a worker with no network (`apps/web/lib/heic-decoder.ts` is the interface an app replaces, and [`docs/third-party.md`](docs/third-party.md) has its licence). The two small copies are at quality 80 (`DERIVED_JPEG_QUALITY`), a thumbnail lower when it would pass 50 KB (`THUMB_TARGET_BYTES`), and the master at 92, or lower when it would pass 4 MB, the most the photo check takes. The Worker trusts none of it: `checkPhotoCopies` reads each file's type and size from its own bytes, stores only cleaned bytes, and the photo check scores every copy. Photographs saved before keep their lossless `master.webp` (the database stores each photograph's own `master_key`; the image route and the repair command accept either name, built from the id). The file names are in `packages/core/src/photo-keys.ts`, and the database's `photos_*_key` rules accept nothing else, so a new name needs a migration that is applied before the app that uses it. Photographs saved before this have a lossless `display.webp` until the backfill (step 2) regenerates it as `display.jpg`.

Screens load a copy from a versioned address, `/api/v1/photos/{id}/image/{thumb|display|master}?v={version}`. The version is the photograph's `updated_at` as digits. The database moves it on every change to the row, so a photograph whose files are rewritten (the orientation repair, a backfill) loads from a new address, and a browser never shows the old copy. The route checks the member's sign-in and the database's visibility rules, reads the file on the server, and answers with `X-Content-Type-Options: nosniff`, an `ETag` and `private, no-store`, so the browser's own cache, which no page can empty, holds no member's photograph.

The Feed, a Batch page and Me read their pages from `/api/v1/feed`, up to 24 cards at a time, through the member's own session. The server adds a link to each card, signed with `PHOTO_LINK_SECRET` for that member, photograph and version and good for a few minutes (`PHOTO_LINK_SECONDS` in `lib/photo-link.ts`). The image route still checks the sign-in every time. With a good link it does not ask the database about a thumbnail or screen-size copy; with any other address, and always for the original, it does. Without the secret there are no links and everything still loads, only slower.

Thumbnails and screen-size copies are also kept in Cloudflare's data centre for up to a day, so the next member there needs no read from storage (`lib/edge-photos.ts`). A copy is named by its size, photograph and version only. The route looks for one only after a good link or the database's yes. Originals and family-link pictures are never kept there. In `Server-Timing`, `edge-read` with no `r2-read` is a picture that came from the edge, and no `db-photos` is one that came by its link. How it was measured: [results](docs/audits/signed-links-results.md).

What a member has seen is kept instead in the app's own store on the device, up to 1,500 thumbnails and 150 screen-size copies for 30 days (`packages/core/src/device-photos.ts` holds the numbers). Pages reach it only through `lib/device-photos.ts`, the interface an Android or iPhone app puts its own version behind; the website's version is `lib/device-photos-web.ts`, where the service worker (`public/sw.js`) fills the store and answers from it. [Who owns each piece of state](docs/architecture/state.md) lists this and every other owner. It keeps a picture only if the server marked it for the member whose store is open (`x-device-photo`, sent with a thumbnail or screen-size copy at its current version), under a name made of the size, id and version, never the address. A page opens the store for its member, and it is wiped before a sign-out, when the home or sign-in page opens, when another member signs in, after an account is deleted and whenever the server answers that the session has ended (member screens call the app's routes through `lib/member-fetch.ts` for this). Removing a photograph or blocking a member forgets those copies. The switch, the space used and a remove button are in Settings.

A batch family link has no member session. It loads `thumb` and `display` (never the original) from `/api/v1/shared/photos/{id}/image/{thumb|display}?v={version}`. That route accepts only a browser holding a family link's cookie, shows only what that live link shows (`share_link_shows`: its batch's photographs that are clear and not removed), builds the storage key from the photograph's id alone, and never marks a picture for the device's store. At its current version the browser may keep one for an hour (`FAMILY_IMAGE_SECONDS`); at any other it checks again every time. Nothing in the app signs a storage address any more.

Rolling this out, in order:

0. Apply `supabase/migrations/20261218180000_photo_versions.sql` by hand, BEFORE the app that reads `updated_at` is deployed. It adds `photos.updated_at` and a trigger that moves it on every update, and changes no photograph, file, key or access rule. To undo it, roll the app back first, then run `supabase/rollbacks/20261218180000_photo_versions.down.sql` by hand.
1. Apply `supabase/migrations/20261218120000_photo_thumbnails.sql` by hand. It adds `thumb_key`, `width` and `height` and changes nothing that exists. To undo it, run `supabase/rollbacks/20261218120000_photo_thumbnails.down.sql` by hand. That folder is not a migrations folder, so the CLI never applies it.
2. Backfill the photographs saved before thumbnails: it makes each missing thumbnail and size, makes a thumbnail over 50 KB again, and replaces each lossless `display.webp` with a `display.jpg` (1600 px, quality 80, the same as an upload). The master is never written, and the old `display.webp` stays in storage. With the environment variables below exported, or loaded with `node --env-file`:

```bash
pnpm --filter web backfill:thumbnails            # dry run: reads, writes nothing, prints old and new display sizes
pnpm --filter web backfill:thumbnails -- --apply # writes the thumbnails and display files, then saves the keys and sizes
```

   This command runs in Node on your own computer, where the bucket binding does not exist, so it is the one place that still signs its requests with an R2 key (`lib/r2-s3.ts`). It needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET_NAME`, never prints their values, and is safe to run twice. To put one photograph back, set its `display_key` to `photos/{id}/display.webp` (the old file is still there).
3. Apply `supabase/migrations/20261222140000_master_jpeg_key.sql` by hand, with its pre-check and post-check in `supabase/checks`. Until then the database refuses every new photograph ("Could not save that photograph"), because its first rule took only `master.webp`. It changes no photograph. (Applied to the live database on 22 December 2026.)
4. Merge and deploy.

## A second copy of the photographs

A small program of its own (`apps/web/vault`) copies every photograph to a second, locked bucket once an hour. The site cannot reach that bucket. Once a day the site erases the files of photographs that were removed a while ago (`apps/web/lib/photo-erasure.ts`, with `supabase/migrations/20261229120000_photo_erasure.sql`, which must be applied before the site is deployed). How both work, the settings, and how to bring a photograph back: [`docs/runbooks/photo-copies.md`](docs/runbooks/photo-copies.md).

## Restore a backup

Supabase Free will not restore itself. [Restoring the database](docs/runbooks/restore-database.md) has the steps, and `pnpm --filter web restore:database` does the work: into a new, empty project only, with the rights from the migrations and the rows from the backup. Only you hold the passphrase.

If somebody got in, or photographs or details got out: [the bad day](docs/runbooks/bad-day.md).

## Sharing, install and the landing page

The landing and sign-in pages are drawn on the server and send no member code to the browser: the Supabase client, the query cache and the toasts load only on member pages (`app/(member)/layout.tsx`) and the family link page. Sign-in loads the Supabase client when the button is pressed. `lib/landing-bundle.test.ts` measures the built landing page and fails if that changes, so CI builds before it tests.

The sharing image (`public/og.png`), the app icons and `favicon.ico` are drawn from the colour tokens in `app/globals.css` and the words in `content/copy`. After changing either, redraw them and commit the files (the manifest, metadata and icon tests fail until you do):

```sh
pnpm --filter web exec playwright install chromium   # once
pnpm --filter web brand:images
```

The script uses Playwright's Chromium, a dev dependency like the other test tools (it never reaches users). On the Mac that drew them, redrawing from an unchanged tokens file and copy gave the committed files byte for byte; another machine's font rendering may differ slightly, so commit a redraw only when the tokens or the copy changed. `manifest.webmanifest` and `icon.svg` repeat two token colours because a file cannot import them; `lib/manifest.test.ts` checks both.

`public/sw.js` keeps two things: a versioned copy of the app's own public files (icons, fonts, manifest), and the photographs a signed-in member has seen, as described under [Photograph copies and thumbnails](#photograph-copies-and-thumbnails). Never a page, a list, an original or anything from a family link. Change a file in its list, then raise `VERSION`. `lib/service-worker.test.ts` runs the real file and tries to make it keep something private.

## Speed budget

`apps/web/performance-budget.json` holds the limits, once: the script the signed-out landing page may load, one archive tile image, all the fonts together, and the lowest Lighthouse accessibility score. Raising a limit is one visible edit to that file, in the pull request that needs it. `lib/performance-budget.ts` reads and validates it, and every check that enforces a limit reads it through there (a test fails if one keeps its own copy).

- `pnpm --filter web test:budget` is the budget step CI runs right after the build: the performance-budget file, the landing bundle (measured from the build), the fonts and the tile image sizes. Build first (`pnpm --filter web build`); the bundle test builds for itself if there is no build.
- `pnpm --filter web test:e2e` runs `e2e/landing.spec.ts` in Playwright's Chromium on the landing and sign-in pages: they open, what the browser fetched stays within the script and font limits, and Lighthouse scores accessibility at or above the minimum. Build first. Install the browsers once with `pnpm --filter web exec playwright install chromium webkit`.
- The same command runs `e2e/member-screens.spec.ts`: Feed, Batch, Me, the viewer, the upload sheet, Settings and sign-out as a signed-in member, in light and dark, in Chromium and WebKit (Safari's engine), at the five sizes in `e2e/member-projects.ts`. Each screen must open, fit the width and pass axe. One size alone: `pnpm --filter web test:e2e --project=member-webkit-390`.
- `pnpm --filter web test:e2e:all` runs every browser test in five parts side by side, in 12 to 13 minutes on Sunil's Mac. Build first. Each part gets its share as CI's machines do, by how long each file took before, and has its own servers, fake backend, ports, storage and one test at a time, and the run ends with CI's own check that every test on the unsplit list ran once and passed. Add a number for more or fewer parts, 1 to 8. On a Mac put `caffeinate -i` in front and keep the lid open: sleep makes tests fail. The measurements are in `docs/audits/local-browser-tests-results.md`.

The browser tests serve the build with `vite.e2e.config.ts`, which reads no env file and needs no Cloudflare sign-in, and `lib/e2e-env.ts` gives that server Turnstile's published test keys and empties every other secret, even one set in your shell. They use no real sign-in, no real database and no storage, and CI gives them no secrets.

The member screens get a second server, pointed at a fake backend (`e2e/fake-backend.ts`) that Playwright starts with it: a made-up member, made-up photographs (`e2e/fake-data.ts`) and a sign-in whose signing key is made fresh for each run. It answers on this computer only, and refuses to start with any other address or with one of the app's secrets set. A screen that asks it for something it does not know gets a 501 and the test fails; add the call to `e2e/fake-rest.ts`.

How fast the live site is on a real phone, against its targets, is in [the final proof](docs/audits/final-proof-results.md), with how to measure it again.

## Checks on every pull request

`.github/workflows/ci.yml` runs every check on every pull request and on `main`, side by side on separate machines. The browser tests are shared between several, so that all end at about the same moment: each gets whole test files, each in one browser and size, by the times in `e2e/browser-test-times.json`. When the machines no longer end together, refresh those times from one or more finished runs with `pnpm --filter web test:e2e:times <run number>`; an old time only makes a run slower. The last job, "Lint, types, tests, and build", is the one check `main` requires. It fails unless every other job passed and `scripts/check-browser-tests.ts` finds that the machines together ran every browser test in the unsplit list, once each. To use more or fewer machines, change the `shard` list, in `repeat-browser-tests.yml` too, and nothing else; a test stops at the number of jobs GitHub runs at once for this account. The browser machines start from Playwright's own image, so after a Playwright update change its version and digest there too (a test says so). The measurements, and what was left out and why, are in `docs/audits/ci-speed-results.md`.

## Later phases

Phase 1 is operational: invite 8–10 alumni from the 1970s through the 2010s, load 200–300 photographs, and share `/batch/YYYY` with anniversary batches. Move on after about 500–1,000 verified alumni and 3,000 tagged photographs.

Phase 2 adds the Android and iPhone apps, plus push tokens, book orders, and restoration. The apps are the same screens and view-models in a Capacitor shell, on `packages/core` and `/api/v1`. Only what touches the device changes: each such piece is one interface in `apps/web/lib` with the website's version beside it (`device-photos.ts` and `device-photos-web.ts`, for example), and [Who owns each piece of state](docs/architecture/state.md) says for each what an app puts in its place. Sign-in and links stay real addresses through `/auth/callback`, so a deep link can open them. Older phones and iPads have been tested at their screen sizes only, not on real devices ([the final proof](docs/audits/final-proof-results.md)). The print master is already stored at `photos/{id}/master.jpg` (`master.webp` for photographs saved before). A mobile app uploads as the website does: `POST /api/v1/uploads` with the files `master`, `display` and `thumb` made by `makePhotoCopies`, and the day the photograph was taken as `captureDay`. Photograph read and upload policies stay free of any subscription check.

Phase 3 adds an opt-in directory listing table. City and profession on the profile stay free. No ads and no donation prompts.

## Red lines

Do not paywall viewing or uploading. Do not place ads over the archive. Do not ask alumni to cover server costs. Do not use the school crest.
