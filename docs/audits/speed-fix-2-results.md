# Speed fix 2: one call per screen, and a lighter original (results)

Measured on 2026-12-21, from a laptop in India to the Mumbai Supabase project, with the Worker running locally (production build through `vite preview` on port 4174, and `vite dev` on port 5173). "Before" is `main` at `0d09fff` (Fix 1) against the database as it was; "after" is this branch against the database with migration `20261222120000_one_call_per_screen.sql` applied (pre-check 5 of 5 ok, post-check 7 of 7 ok, KEEP rows identical, applied with Sunil's yes). Each cell is a fresh browser context (cold cache), signed in as a member, desktop (1280 px) and mobile (Pixel 7 profile, 412 px, touch). Median of 4 runs. The scripts are not committed; they were one-off.

**Columns.** *First byte* is the browser's `responseStart` for the page. *Server total* and *Server DB steps* come from the page's own `Server-Timing` header (total time in the Worker, and how many database steps ran before the HTML was sent). *Browser DB calls* counts requests the page itself sends to Supabase (`/rest/v1`) while it loads. *First tile* is when the first thumbnail finished downloading (empty where a screen has none, and not captured in the dev server runs).

## What changed, in calls

| Screen | Database calls before | after |
|---|---|---|
| Every member page (header: profile, vouching flag, unread count) | 3 on the server | **1** (`viewer_context`) |
| Feed | 3 in a row in the browser (`feed_photos`, then each photo's versions and sizes, then likes) | **1** (`feed_photos`) |
| Batch | 5 (the Feed's three, plus a second "is the archive empty" Feed) | **1**; a second call only when a filtered page comes back empty |
| Me | 4 in a row (photos, tags, names, likes) | **1** (`feed_photos` for one uploader) |
| Bell | 2 (notices, then names and which photos open) | **1** (`notices_page`) |
| Settings, blocked list | 2 (blocks, then names) | **1** (`blocked_members`) |
| Photograph's page | 3 on the server (photo, then uploader's name and tags, tags then names) plus likes in the browser | **1** (`feed_photos` for one photo); the uploader's name comes in the same call, for own photos and anyone's (S1b) |

Not changed: Settings' family links still ask the Worker (`/api/v1/shares`), which makes 2 calls with the server's own key. That belongs to the later "images and API" phases.

## Reading the numbers

- **The server side is the clean result.** Every member page went from 3 database steps to 1 (the photograph's page from 5 to 2), and the Worker's total time fell by about 40 to 140 ms on each screen (for example Feed 224 to 66 ms and Settings 140 to 87 ms on the production build, desktop). The first byte follows it.
- **The browser side drops from 3, 3, 5 and 1 calls to 1** on the Feed, Me, Batch and photograph pages.
- **The test data is tiny**: the live database holds 1 member, 1 photograph, no notices and no blocks. So the calls that only run when there is data (the bell's names and photograph check, Me's tags, the photograph page's tag names and likes) were not exercised live, and the "before" counts for the bell and the photograph page are understated. Those chains are counted by unit tests instead (`use-notices`, `use-my-photos`, `photo-read`, `use-archive`, and the PGlite tests of every function).
- **Supabase stalls (the audit's D12) still show in single cells.** For example the Feed's first tile in the production "before" run (6.9 s) and Batch's first tile in the "after" run (4.0 s) each have one stalled run in them, and `/me` on desktop "after" caught a 0.5 s database call. Medians of 4 limit this but do not remove it. Judge by the server columns and the call counts.
- **Tab switches did not change** (about 110 to 150 ms either way): they were already one render, and the member header's one call replaces three that ran side by side.

## Measurements

#### prod, desktop (median of 4 runs, ms, cold cache)

| Screen | First byte before | after | Server total before | after | Server DB steps before | after | Browser DB calls before | after | First tile before | after |
|---|---|---|---|---|---|---|---|---|---|---|
| / (app open) | 225 | 173 | 144 | 79 | 3 | 1 | 3 | 1 | 993 | 926 |
| /archive (Feed) | 228 | 68 | 224 | 66 | 3 | 1 | 3 | 1 | 6879 | 927 |
| /batch/2002 | 212 | 73 | 206 | 70 | 3 | 1 | 5 | 1 | 1063 | 3970 |
| /me | 181 | 252 | 176 | 248 | 3 | 1 | 3 | 1 | 896 | 1176 |
| /notifications (bell) | 187 | 81 | 182 | 78 | 3 | 1 | 1 | 1 | None | None |
| /settings | 145 | 90 | 140 | 87 | 3 | 1 | 1 | 1 | None | None |
| /photo/:id | 260 | 165 | 256 | 160 | 5 | 2 | 1 | 0 | None | None |
| tab switch to me | 124 | 107 | | | | | | | | |
| tab switch to settings | 128 | 116 | | | | | | | | |

#### prod, mobile (median of 4 runs, ms, cold cache)

| Screen | First byte before | after | Server total before | after | Server DB steps before | after | Browser DB calls before | after | First tile before | after |
|---|---|---|---|---|---|---|---|---|---|---|
| / (app open) | 234 | 163 | 148 | 80 | 3 | 1 | 3 | 1 | 966 | 823 |
| /archive (Feed) | 163 | 60 | 158 | 58 | 3 | 1 | 3 | 1 | 943 | 1570 |
| /batch/2002 | 155 | 68 | 150 | 65 | 3 | 1 | 5 | 1 | 963 | 691 |
| /me | 140 | 75 | 136 | 73 | 3 | 1 | 3 | 1 | 1271 | 624 |
| /notifications (bell) | 190 | 74 | 186 | 72 | 3 | 1 | 1 | 1 | None | None |
| /settings | 154 | 77 | 149 | 71 | 3 | 1 | 1 | 1 | None | None |
| /photo/:id | 236 | 164 | 230 | 160 | 5 | 2 | 1 | 0 | None | None |
| tab switch to me | 125 | 129 | | | | | | | | |
| tab switch to settings | 130 | 129 | | | | | | | | |

#### dev, desktop (median of 4 runs, ms, cold cache)

| Screen | First byte before | after | Server total before | after | Server DB steps before | after | Browser DB calls before | after | First tile before | after |
|---|---|---|---|---|---|---|---|---|---|---|
| / (app open) | 264 | 200 | 170 | 86 | 3 | 1 | 3 | 1 | None | None |
| /archive (Feed) | 227 | 109 | 221 | 106 | 3 | 1 | 3 | 1 | None | None |
| /batch/2002 | 171 | 94 | 164 | 88 | 3 | 1 | 5 | 1 | None | None |
| /me | 156 | 100 | 151 | 96 | 3 | 1 | 3 | 1 | None | None |
| /notifications (bell) | 184 | 108 | 180 | 100 | 3 | 1 | 1 | 1 | None | None |
| /settings | 186 | 157 | 180 | 152 | 3 | 1 | 1 | 1 | None | None |
| /photo/:id | 344 | 261 | 339 | 256 | 5 | 2 | 1 | 0 | None | None |
| tab switch to me | 144 | 148 | | | | | | | | |
| tab switch to settings | 168 | 156 | | | | | | | | |

#### dev, mobile (median of 4 runs, ms, cold cache)

| Screen | First byte before | after | Server total before | after | Server DB steps before | after | Browser DB calls before | after | First tile before | after |
|---|---|---|---|---|---|---|---|---|---|---|
| / (app open) | 236 | 182 | 148 | 90 | 3 | 1 | 3 | 1 | None | None |
| /archive (Feed) | 159 | 92 | 155 | 87 | 3 | 1 | 3 | 1 | None | None |
| /batch/2002 | 172 | 98 | 168 | 94 | 3 | 1 | 5 | 1 | None | None |
| /me | 175 | 99 | 171 | 94 | 3 | 1 | 3 | 1 | None | None |
| /notifications (bell) | 155 | 95 | 152 | 91 | 3 | 1 | 1 | 1 | None | None |
| /settings | 202 | 99 | 198 | 94 | 3 | 1 | 1 | 1 | None | None |
| /photo/:id | 219 | 191 | 215 | 187 | 5 | 2 | 1 | 0 | None | None |
| tab switch to me | 153 | 156 | | | | | | | | |
| tab switch to settings | 153 | 148 | | | | | | | | |

## Stored originals

New uploads store `master.jpg` at JPEG quality 92 (`MASTER_JPEG_QUALITY`) instead of the lossless `master.webp`. The photograph is turned upright before encoding, so the master carries no orientation tag; the upload path's checks (sign-in, Turnstile, type and size from the bytes, pixel limits, burst limit) are unchanged and run before the encoder. A synthetic 12 MP photograph (4032 by 3024, grainy on purpose so it is hard for a JPEG) measured on this Mac:

| | Lossless WebP (before) | JPEG q92 (after) |
|---|---|---|
| Master file | 20.6 MB | 3.1 MB |
| Encoding the master | 90 ms | 216 ms |
| Whole `encodePhoto` (decode, resize, three encodes) | 600 ms | 721 ms |

The test pictures are not real photographs, so the real ratio will differ (the audit's smoother test image gave a 3.7 MB lossless master for a 0.9 MB upload). The master costs about 120 ms more CPU per upload; that matters on the Paid plan only in being small, and the Free plan was already far over its 10 ms limit (see Fix 1's limits table). No real photograph was uploaded, so upload time is still not measured.

Photographs saved before keep `master.webp`: the database stores each photograph's own `master_key`, the image route and the orientation repair command accept either key (built from the id, never taken from the row), a repair writes the master back in the format and under the key it already has, and account deletion lists both names. One side effect: account deletion now covers 3 photographs per round instead of 4 on the Free plan, because each photograph has one more file name to try (audit R17, a later phase).

## Security checks

- Every new or remade function runs as the caller (`security invoker`) with an empty `search_path`; none is `security definer`. Visitors and the server's key are refused (tests and the post-check). `held_photos` also loses the server's key's right to call it, which nothing used.
- `feed_photos` still lets `can_read_photo` decide who sees what. The two new filters (one uploader, one photograph) only narrow the result; a held photograph is still seen by its uploader and admins only, a blocked member's photographs are still hidden, and a removed one never shows. Likes are counted by `photo_like_summary`, the one existing rule, so a card and the Like button cannot disagree, and nobody learns who liked.
- `viewer_context`, `notices_page` and `blocked_members` read only the caller's own rows (`auth.uid()`), take no member id, cap their list lengths and page sizes (20 kinds, 50 notices, 100 blocks a page), and leave out a notice from a member the caller blocked, as the old reads did. A test in `likes-boundary` keeps `notices_page` free of any member argument.
- The migration changes no row and no table right (the post-check's KEEP rows match the pre-check's), and the old app's eight-argument `feed_photos` call still works against it, so applying it before the merge is safe. The rollback restores both old functions with their old bodies and rights, tested against the catalogue.
- A held-photograph boundary test now pins this migration to "asks the read rule once, redefines nothing".
- Images: a stored key is served only if it is exactly one of the two keys built from the photograph's id, and its type comes from the key alone, with `X-Content-Type-Options: nosniff` as before.
- The timing runs used Sunil's own session in a fresh browser for read-only page loads (no uploads, likes or other writes); the cookie file was deleted afterwards.

## Not changed, as scoped

The old archive and glance links stay until after 23 Dec. R2 is still reached over the web API. Image resizing is still on the Worker.
