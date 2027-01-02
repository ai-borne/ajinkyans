# The second copy of the photographs

Members' photographs live in the bucket `ajinkyans-photos`. A copy of every one is kept in a second private bucket, `ajinkyans-photo-vault`. This page says how that works, how to bring a photograph back, and what to do when Sentry writes about it.

This file holds settings only. Never put a key or token in it: the repository is public.

## How it works

- A program of its own, the Worker `ajinkyans-vault` (`apps/web/vault`, `apps/web/lib/photo-vault.ts`), runs at 23 minutes past every hour and copies what is new. It has no address, so nobody can call it. The site itself is not given the second bucket and cannot reach it. The same program also looks whether the database's weekly backup is there ([restoring the database](restore-database.md)).
- Each week has a full set of its own, in a folder named by its Monday: `sets/2026-12-28/photos/…`. On Monday the program starts the next one.
- Cloudflare locks every copy for 30 days: until then no key and no program can change or delete it. After 30 days Cloudflare deletes it. The program has no code that deletes.
- The site reaches the live bucket through its own binding and holds no key. The key `ajinkyans-photos`, for programs outside Cloudflare, reaches the live bucket only and never the second one (set on 30 December 2026). Nothing below needs a key.
- So at any moment four or five sets are there, and a photograph that disappears from live storage can be brought back for at least 23 days.

### Deleted means deleted

| What | Hidden | Files erased from live storage | Gone from the copies |
|---|---|---|---|
| A member removes their own post | at once | after 7 days, by the site's daily job | within 40 days |
| A member deletes their account | at once | at once | within 40 days |
| An admin takes a photograph down | at once | after 180 days (India's IT Rules, 2021, rule 3(1)(g)) | within 40 days after that |

The days are in `packages/core/src/constants.ts` and, for the database, in the migration `20261229120000_photo_erasure`. The privacy page is made from the same numbers.

### Files that belong to no photograph

An upload that is cut off can leave files behind that no record names. The site's daily job (2:47 at night in India, `apps/web/lib/stray-files.ts`) looks for them: files in the live bucket older than a day, whose photograph the database says it has no row for. A removed or held photograph has a row, so its files are never among them.

- **It starts by only counting.** In Cloudflare open Workers, `ajinkyans`, Logs, and look for the line with `strayFiles` in it. `photographs` is how many it looked at, `strays` are the ids with no record, and `erased` is how many it erased.
- **To let it erase:** set `ERASE_STRAY_FILES=on` in `apps/web/.dev.vars` and deploy. It then erases the files of at most 8 photographs a night. To stop it: `off`, and deploy. In a hurry, change the secret in Cloudflare (Workers, `ajinkyans`, Settings, Variables and Secrets), which needs no deploy.
- **When 25 or more have no record, it erases nothing** and Sentry writes `PhotoErasureError`, step `behind`. Then it is rather the records that are missing: see [restoring the database](restore-database.md).
- **Before the database is restored from a backup, switch it off.** Photographs added after the backup have files and no record. The copies still hold those files for at least 23 days.

## Settings of the bucket `ajinkyans-photo-vault`

Cloudflare, R2, the bucket, Settings. Nothing in git sets them.

| Setting | Value |
|---|---|
| Location | Asia-Pacific |
| Public Development URL, custom domains, CORS | off, none, none |
| Bucket Lock Rules | `keep-copies`: every file, 30 days |
| Object Lifecycle Rules | `remove-old-copies`: delete every file after 30 days |

**Never remove the lock rule to make something work.** It is the one thing that stands between a stolen key and the copies.

## Setting it up, or again from nothing

1. Make the bucket with the settings above. Set the lock before anything is copied.
2. Apply the migration `20261229120000_photo_erasure` with its two checks. Claude Code asks Sunil before each `psql` command.
3. Merge, then deploy the copying program. Sunil runs this in a terminal, because Claude Code refuses every deploy: `pnpm --filter web deploy:vault` to check, and the same with `-- --deploy` for real. Deploy it again only when it changed.
4. After the next 23rd minute, look at Workers, `ajinkyans-vault`, Logs. The line says how many files were copied, and how many failed.
5. Deploy the site, which starts the daily erasing. Do this last, so that everything has been copied before anything is erased.

## Bringing photographs back

In Terminal, in the project's folder. It uses your Cloudflare sign-in and needs no key. Without `--restore` it only looks and says what it would do.

| What happened | Command |
|---|---|
| One photograph's files are gone | `pnpm --filter web restore:photos -- --photo=<id>` |
| Many or all are gone | `pnpm --filter web restore:photos -- --all` |
| Files are there but wrong (damaged or swapped) | the same, with `--set=<the Monday of a week before the damage> --replace` |

Read what it says, then run it again with `--restore` at the end. The id is the last part of the photograph's address on the site.

Only photographs that the database still shows are brought back. If the database is lost too, restore that first. A post its member removed by mistake can be put back within 7 days in the database alone, since its files are still there. After that, put the row back, then run the command, then delete the photograph's row in `erased_photos`.

Tried on 2026-12-27: the three files of a test photograph were deleted from live storage, and the site answered "not found". The command brought all three back, each the same as before, and the site showed the photograph again. Deleting a locked copy, with the owner's own sign-in, was refused: "The object is locked by the bucket policy."

## When Sentry writes

- **`gone`: many photographs' files left live storage.** Somebody deleted a large account, or something is wrong. Look the same day. In Supabase, compare the number of rows in `photos` with last week. If the rows are there and the files are not, find out why first, then bring them back with `--all`. You have 23 days before the first copies go.
- **`copy`:** one or a few files. The next round tries again. If it goes on for a day, read the Worker's logs.
- **`behind`:** more photographs than a day's rounds can copy. Raise `copies` in `VAULT` (`apps/web/lib/photo-vault.ts`).
- **`list`, or a missed check-in:** the program cannot read a bucket or does not run. Look at Cloudflare's status page, then at Workers, `ajinkyans-vault`, Logs. The copies already made are safe meanwhile.

## Switching it off

- The copying: Cloudflare, Workers, `ajinkyans-vault`, Settings, Trigger Events, remove the timer. Then mute the monitor `ajinkyans-photo-copies` in Sentry, or it writes after three hours. Copies already made go after 30 days, so do not leave it off for long.
- The erasing: Cloudflare, Workers, `ajinkyans`, Settings, Trigger Events, remove the timer. The next deploy of the site puts it back.
