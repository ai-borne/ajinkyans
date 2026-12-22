# Speed fix 4: photographs through the Worker's own bucket binding (results)

Written on 2026-12-22. Covers audit R15 and the storage half of D7. No database change, no deploy.

## Settle this before merging: the Cloudflare account

The bucket name is right, but the Mac was signed in to a different Cloudflare account from the one that holds the bucket. Starting the build with the bucket connected, Cloudflare answered `R2 bucket 'ajinkyans-photos' not found` (code 10085) and the server did not start. The old path took its account from `R2_ACCOUNT_ID` in `.dev.vars`, so the difference stayed hidden. A deploy from `main` would have met it too, because `main` already declares this binding.

The sign-in in use can reach only one account. With no account id set and nobody to ask, the dev server stops if a sign-in can reach several, and here it went ahead with one. So setting the id alone is not enough: the project needs a sign-in for the right account.

The fix is two steps on the computer, both in the README under "The Cloudflare account": set `CLOUDFLARE_ACCOUNT_ID` in `apps/web/.env`, which git ignores, and give this project its own sign-in with `cf auth create` and `cf auth activate`. The id is not in this repository, and `lib/cloudflare-account.test.ts` fails if one is added.

Until that is done, `pnpm dev` on this branch does not start. That is on purpose: an emulated bucket would let it start, but an upload would then save its row in the live database and its files only on the laptop.

## What changed

| | Before | After |
|---|---|---|
| Worker reads, writes, deletes | Signed S3 API whenever the `R2_*` keys were set | Bucket binding, always |
| R2 keys in the Worker | 4 secrets | None: not declared, not typed, not in the build |
| An upload's three files | One after another | At the same time |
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

**There is no "after" number for real photographs yet.** What exists:

| | Value | Source |
|---|---|---|
| Thumbnail, whole request, before | 281 ms (median of 12) | Fix 1, laptop, signed API |
| of which the R2 read | 212 ms, `desc="s3"` | Fix 1 |
| of which the database | 63 ms | Fix 1 |
| Upload's three writes, before | never measured | needs a real upload |
| Any real read or write, after | not measured | the bucket is in an account this Mac is not signed in to |

What can and cannot be compared:

- **An emulated bucket says nothing about speed.** It is a folder on this Mac. It was used only to check behaviour.
- **A connected bucket on localhost is not a fair "after" either.** Each call goes from the laptop through a Cloudflare proxy to R2, a trip a deployed Worker does not make. It could look no faster than the signed path, or slower.
- **The "before" is not a production number.** The laptop's signed call crossed the internet. Inside Cloudflare the signed path would have been quicker than 212 ms.

So the expected 0.2 to 0.4 s per image is **not confirmed, and looks high**: the whole R2 read was 0.21 s, so that is the most a thumbnail could have gained even from the laptop. In production the gain should be smaller. For uploads, three writes in a row become about as long as the slowest one, normally the original.

**After the first deploy**, with `SERVER_TIMING` on, open the Feed and add one photograph, then read the `Server-Timing` header:

- `r2-read;desc="binding"` on an image, against 212 ms.
- `r2-save;desc="binding"` on an upload: the real wait for the three files.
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

- **Phone-side resize.** On 2026-12-22 its working copy and this branch changed no file in common, but it was still in progress. If it goes on to change `app/api/v1/uploads/route.ts`, this branch's part there is small: one import, the storage block (now `savePhotoCopies`) and the clean-up line after a refused insert (`discardPhotoCopies`). `lib/upload-boundary.test.ts` checks the same lines.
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

Not debt but open: the account above, and the numbers that need a deploy.
