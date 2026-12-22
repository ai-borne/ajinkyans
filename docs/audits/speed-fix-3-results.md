# Speed fix 3: resize photographs on the phone

22 December 2026. No database change. Not deployed.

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
- **A real upload, start to finish.** This worktree has no `.dev.vars`, so nothing was uploaded to the real services. The steps were run against made-up ones, and the resizing in real Chromium.
- **Real phones.** Slowing Chromium's processor is not a phone. Safari and HEIC photographs were not tested.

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
