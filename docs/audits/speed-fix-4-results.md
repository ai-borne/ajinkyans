# Speed fix 4: photographs through the Worker's own bucket binding (results)

Written on 2026-12-22. Covers audit R15 and the storage half of D7. No database change, no deploy. Brought up to date the same day with the phone-side resize (PR #58), which was merged first.

## The Cloudflare account (settled)

The bucket name was right, but the Mac was signed in to a different Cloudflare account from the one that holds the bucket, so the server first refused to start: `R2 bucket 'ajinkyans-photos' not found` (code 10085). The old path took its account from `R2_ACCOUNT_ID` in `.dev.vars`, which hid the difference. A deploy from `main` would have met it too, because `main` already declares this binding.

`CLOUDFLARE_ACCOUNT_ID` is now set in the git-ignored `apps/web/.env`, and the project has its own Cloudflare sign-in (the README's "The Cloudflare account"). With both in place, on 2026-12-22:

- the production build and the dev server start with the real bucket connected;
- this branch's `getPhotoObject` read the thumbnail and display copy whole, with their tags, and a file that does not exist read as nothing;
- the bucket holds one photograph and the database lists one, so they match.

After #58 was merged in, the same check was run again from the dev server: `getPhotoObject` read all six files of the two photographs now in the bucket, each whole and of the type its name says (the largest, a 1.92 MB original, in 616 ms once warm). A missing file again read as nothing. Without a sign-in, the image and upload routes still answer 401.

Two real 12 MP photographs, one portrait and one landscape, were then added on localhost by a signed-in member. All six files were written through the binding on the first try and read back whole, with the right sizes and no extra metadata. Both rows were saved with their tag, the photo check cleared both, and the archive loaded both thumbnails. The whole requests took 6.8 s and 6.0 s. As with reads, the writes went through the localhost proxy, so these times say nothing about production.

**Do this in every checkout, including the main folder, before running this code there**, or the server will not start. The account id is not in this repository, and `lib/cloudflare-account.test.ts` fails if one is added.

## What changed

| | Before | After |
|---|---|---|
| Worker reads, writes, deletes | Signed S3 API whenever the `R2_*` keys were set | Bucket binding, always |
| R2 keys in the Worker | 4 secrets | None: not declared, not typed, not in the build |
| An upload's three files | One after another | At the same time (#58 does the same; this branch uses its code, `lib/photo-store.ts`) |
| A failed write | Removed the files written so far | Waits for every write to end, then removes all three |
| A failed storage call | Retried by the signing library (up to 10 times for a write) | Tried once more (`R2_ATTEMPTS`) |
| Account deletion | 3 photographs a round, one request per file | Up to 166 a round, one call for all their files |
| Local development | Real bucket, with the keys | Real bucket, with the Cloudflare sign-in the AI check already uses |

Account deletion had to change with it: its round size was worked out from the signed path's one request per file. A round is now as many photographs as one bucket call holds (1,000 names, 6 per photograph) and still fits the Free plan's 50 subrequests. The session, typed number, last-admin check and signed progress token are the same in every round.

## Where a signed request is still used, and why

- **The repair command** (`scripts/backfill-thumbnails.ts`, through `lib/r2-s3.ts`). It runs in Node on a person's own computer, where there is no Worker and so no binding.
- **The weekly backup** (`.github/workflows/backup.yml`) runs on GitHub and writes to the separate backups bucket. Not changed.

Nothing else signs a request, and nothing hands a signed address to a browser. `lib/storage-boundary.test.ts` fails if app code loads the signed client or names an R2 key.

## Measurements

**There is no production "after" number yet.** What exists:

| | Value | Source |
|---|---|---|
| Thumbnail, whole request, before | 281 ms (median of 12) | Fix 1, laptop, signed API |
| of which the R2 read | 212 ms, `desc="s3"` | Fix 1 |
| of which the database | 63 ms | Fix 1 |
| Upload's three writes, before | never measured | needs a real upload |
| A real read through the binding, from localhost | about 400 ms (388 to 415 ms; the first two, on a cold start, 547 and 559 ms) | 6 reads of one 17 KB file size, laptop, dev server |
| A real upload's three writes, after, from localhost | 2.3 s and 2.8 s for all three together (added up, 6.0 s and 6.6 s) | two 12 MP photographs sent at once, laptop, dev server |

What can and cannot be compared:

- **An emulated bucket says nothing about speed.** It is a folder on this Mac. It was used only to check behaviour.
- **Localhost is slower with the binding, not faster**: about 400 ms a read, against 212 ms signed. Each call goes from the laptop through a Cloudflare proxy to R2, a trip a deployed Worker does not make. So photographs will load more slowly in local development after this change, and that says nothing about production.
- **The "before" is not a production number.** The laptop's signed call crossed the internet. Inside Cloudflare the signed path would have been quicker than 212 ms.

So the expected 0.2 to 0.4 s per image is **not confirmed, and looks high**: the whole R2 read was 0.21 s, so that is the most a thumbnail could have gained even from the laptop. In production the gain should be smaller. For uploads, three writes in a row become about as long as the slowest one, normally the original.

**After the first deploy**, with `SERVER_TIMING` on, open the Feed and add one photograph, then read the `Server-Timing` header:

- `r2-read;desc="binding"` on an image, against 212 ms.
- `r2-save` on an upload: the real wait for the three files.
- `r2-write;desc="binding x3"`: the three writes' own times added together. They overlap, so this is about what one after another would have cost, and the difference from `r2-save` is the gain from writing together.

For a true production before and after, deploy the commit before this one first with the `R2_*` keys set, and measure the same photographs.

## Checked in the real runtime

The storage code was bundled and run in `workerd` (both installed versions) with an emulated bucket and files of 12 KB, 200 KB and 3.1 MB:

- the size, tag and stored type come back right, and a missing file reads as nothing;
- one delete call takes 996 names, nearly all of them absent;
- when the original's write fails, the save fails and no file is left.

The production build (322 files) holds no signing code and no `R2_*` name. Its config declares the binding.

## Security

- The Worker no longer holds a key that can read and write every photograph, so it cannot leak one. If those secrets were ever set on the Worker, delete them.
- The README asks for one R2 token per bucket, so each key reaches only what its job needs.
- File names are still built from the photograph's id alone and checked before a read. A write to any name that is not a picture or the repair marker is refused before storage is asked. Only `lib/r2.ts` may touch the bucket, and a test enforces it.
- The sign-in, bot check, visibility rules and response headers are unchanged, and the new route tests cover them around storage.
- Localhost writes to the real bucket, as it did before.

## Mobile and scale

An app calls the same `/api/v1` addresses and needs no change. No request does work that grows with the number of members or photographs. An upload opens three connections at once, within the Workers limit of six.

## Overlap with the other sessions

- **Phone-side resize (PR #58).** Merged into `main` first, and `main` is now merged into this branch. The upload flow is #58's, unchanged: `app/api/v1/uploads/route.ts` is the same file as on `main`. Its storage calls now reach the bucket through the binding, because `lib/r2.ts` has no other way. This branch's own parallel save (`lib/save-photo-copies.ts`) is gone, and its `r2-save` timing is now around #58's save.
- **Workers plan.** The Worker no longer makes the copies, so uploads are designed for the Free plan. The largest upload (20 tags, all emailed) makes 38 calls to other services, or 41 if every file has to be written twice, against a limit of 50. The old signing library could retry a write up to 10 times, and each retry counted.
- **Old archive links.** `app/api/v1/glance/...` still calls `getPhotoObject` as before and was not edited, so removing it should not conflict.

## Tech debt

| Incurred | Resolved in this phase |
|---|---|
| The signed path had no use left in the Worker | Moved to `lib/r2-s3.ts` with only the read and write the command needs; the signed delete and its limits are gone |
| Account deletion counted one request per file | Round size now comes from the bucket's own limit |
| The three writes' times overlap, so their sum misleads | `r2-save` times the actual wait |
| The binding has no documented retry, so the switch lost one | One bounded retry, with tests |
| `aws4fetch` was shipped as an app dependency | Now a dev dependency |
| The uploads and member image routes had no test that ran them | Both have one, with the old keys still set to prove they are ignored |
| README and config could drift on secrets | A test compares the two lists |
| Two parallel saves, one from each branch | One is left, #58's `lib/photo-store.ts` |
| #58's upload tests imitated the signed web API, which the Worker no longer uses | They run the real storage code on a made-up bucket, and one more covers every file being written twice |
| Two tests of the upload route | One is left (`wiring.test.tsx`). It also proves that the old keys are ignored, nothing goes over the web, and a failed write leaves no file |
| The Free plan's limit of 50 was written in two places | The upload test uses the one in `lib/account-delete.ts` |

Not debt but open: the numbers that need a deploy.
