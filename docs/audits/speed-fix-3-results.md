# Speed fix 3: resize photographs on the phone

22 December 2026. One database rule was widened, on the live database too (see "The first real upload"). A real signed-in upload on localhost works. Not deployed.

## What changed

The member's device now makes the three copies (`master`, `display`, `thumb`) and sends only those. The Worker checks them, stores them and saves the row. It no longer decodes or encodes a picture, and the picture library is gone from its code (it is a development dependency, used by the repair command).

| | Before | After |
|---|---|---|
| Who resizes | The Worker | The phone |
| Sent | The original, up to 10 MB | Three JPEGs, at most 4 MB + 1 MB + 128 KB |
| Pictures the photo check scores | The display copy | All three, and the worst score decides |
| Requests to other services, no tags | 12 | 14 |
| Requests to other services, 20 tags all emailed | 55 | **38** (the Free plan allows 50) |

The two extra requests are the photo check looking at the master and the thumbnail. A changed page or app could send three different pictures, so scoring one is no longer enough. The tag emails went from one request each to one request for all of them.

## Measured

On an Apple M4, with synthetic grainy pictures. "Before" is the server encoder that uploads used until now, run on the same file.

| | 12 MP (4032 x 3024, 2.6 MB) | 40 MP (8000 x 5000, 8.7 MB) |
|---|---|---|
| **Server CPU before:** decode and make three copies | 699 ms | 2,618 ms |
| **Server CPU after:** check three files and clean them | 1.9 ms | 1.8 ms |
| Server CPU after: base64 for the photo check | 0.3 ms | 0.3 ms |
| Phone work, computer speed | 102 ms | 255 ms |
| Phone work, slowed 4 times | 332 ms | 769 ms |
| Phone work, slowed 6 times | 483 ms | 1,122 ms |
| Bytes sent before | 2.64 MB | 8.69 MB |
| Bytes sent after | 2.03 MB | 2.01 MB |
| Sending time at 5 Mbit/s, worked out from the bytes | 4.2 s to 3.2 s | 13.9 s to 3.2 s |

The whole upload code, in Node with made-up services and a 2.8 MB master, takes 7.3 ms of CPU, and 0.9 ms with a tiny picture. Some of the 7.3 ms is the test's own stand-ins copying the files.

## Not proven yet

- **The Free plan's 10 ms.** The work fell from hundreds of milliseconds to single figures, but these are numbers from a fast computer. Cloudflare's machines may be slower, and only a deployed Worker reports real CPU time. Look at the CPU time of the first uploads after a deploy. Fix 4 (the R2 binding) removes the request signing, which should help.
- **Real phones.** Slowing Chromium's processor is not a phone. Safari and HEIC photographs were not tested.

## The first real upload

Sunil's first two tries on localhost ended with "Could not save that photograph". The trace of both shows the three copies checked and stored, the database refusing the row (400), and the three files then removed, so nothing was left behind.

- **Cause.** The rule `photos_master_key`, from the first migration, took only `photos/{id}/master.webp`. Speed fix 2 (#55) began saving `master.jpg` and did not change the rule, so since then every upload was refused, whatever the photograph. This branch inherited it; resizing on the phone is not involved.
- **Why no test saw it.** The database tests all wrote `master.webp` by hand, and the upload tests use a made-up database that accepts any name.
- **Fix.** `supabase/migrations/20261222140000_master_jpeg_key.sql` lets the rule take `master.jpg` or `master.webp`, each built from the photograph's own id, and nothing else. It was applied to the live database on 22 December 2026; its checks passed before and after. The file names moved to `packages/core/src/photo-keys.ts`, and a test now puts those names through every migration.
- **The "undefined error" in the log** was separate and harmless. The first time a fresh checkout runs, Vite found `exifr` and `zod` late and reloaded the server while a page was rendering, so that page failed once. It happened on every cold start of a clean copy, and stopped once `vite.config.ts` named the two packages. It never affects a deployed site.
- **The Cloudflare account** was not the cause: the photo check runs after the row is saved, and fails by holding the photograph, not by refusing it. This worktree now uses the right one.

### The upload that worked

After the migration, a 12 MP portrait photograph (3024 x 4032) was added from the browser on localhost, against the real database, bucket and photo check. All three files were stored, the row was saved, the photo check cleared it, and the archive then showed its thumbnail.

| Step on the server | Time |
|---|---|
| Sign-in check | 0.74 s |
| Bot check | 0.51 s |
| Earlier copy, member, switch and burst lookups | 0.73 s |
| Storing the three files at once | 1.06 s |
| Saving the row | 0.10 s |
| Photo check of all three copies | about 1.9 s |
| Saving the decision | 0.32 s |
| **Whole request** | **5.4 s** |

2.29 MB was sent: master 1.92 MB, display 329 KB, thumbnail 41 KB. This is one upload on a development server in India, soon after it started, so it is not what a deployed Worker will take. It shows where the time goes: waiting for other services, not picture work.

## Things to know

- **Master quality.** Chrome's JPEG encoder stores colour at half resolution at quality 92, so its master is smaller than the server's was (1.77 MB against 2.78 MB for the 12 MP picture). Brightness detail is kept in full. Very grainy photographs may be saved at quality 87 or 82 to stay under 4 MB, the most the photo check accepts.
- **Master size.** It is capped at 16 megapixels as well as 4096 pixels a side, also for the photo check. Ordinary 4:3 photographs are not affected by the cap; a square one is stored at 4000 x 4000.
- **Pages already open** at the time of a deploy still send one file. They are told to reload.
- **Tag emails** in one request are all sent or all marked failed.
- **Failed R2 writes** are retried by the signing library, and every retry counts towards the 50. Fix 4 removes that library from the Worker.

## Security

- Nothing the phone says about a file is believed. Type and size are read from the bytes; the small copies must be exactly the sizes that follow from the master; anything but a plain, whole JPEG is refused.
- Only cleaned bytes are stored: EXIF (place, camera), other metadata, comments and anything after the end of the picture are removed on the server too, even if a changed app sends them.
- The photo check still fails closed. If any one copy is not clean, cannot be scored or the check is down, the photograph is held.
- A request over the limit is refused before it is read, and one that gives no length is cut off at the limit.
- Sign-in, Turnstile, the upload key, the vouching rule and the burst limit are unchanged and run before anything is stored.

## Tests

Core: sizes, the quality ladder, the JPEG reader and the check of the three files. Web: the upload steps with the real database client, storage code, bot check and tag emails over a made-up internet that counts requests (`lib/upload-photo.test.ts`), and the route's own wiring. Browser: the real resizer in Chromium for all eight EXIF orientations, large, odd-sized and WebP pictures, with the server's check accepting each result (`e2e/photo-resize.spec.ts`).
