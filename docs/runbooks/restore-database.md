# Bringing the database back from a backup

Once a week GitHub makes an encrypted copy of the database and puts it in the private bucket `ajinkyans-backups` (`.github/workflows/backup.yml`). This page brings one back into a new, empty Supabase project. It never touches the live one: the command refuses a project that has anything in it.

This file holds settings only. Never put a key, a password or the passphrase in it: the repository is public.

## Settings of the bucket `ajinkyans-backups`

Cloudflare, R2, the bucket, Settings. Nothing in git sets them.

| Setting | Value |
|---|---|
| Public Development URL, custom domains, CORS | off, none, none |
| Bucket Lock Rules | `keep-backups`: every file, 30 days. Until then nobody can change or delete a backup |
| Object Lifecycle Rules | `remove-old-backups`: delete every file after 35 days, so about five are kept. **Only while the alert below works** |

The program that copies the photographs also looks here once an hour, and Sentry writes `DatabaseBackupError` when there has been no new backup for 8 days (`apps/web/lib/backup-watch.ts`). GitHub itself says nothing when it stops starting the job.

## Before you need it

- The backup passphrase has to be somewhere you can reach without this computer. Without it nobody can open a backup, and GitHub does not show it again.
- This computer needs `gpg`, and `psql` and `pg_restore` of Postgres 17 or newer. An older one cannot open the file. On a Mac: `brew install gnupg postgresql@18`, then `export PATH="$(brew --prefix postgresql@18)/bin:$PATH"` in the Terminal window you use.

## The steps

First of all, switch off the nightly erasing of files that have no record: set the secret `ERASE_STRAY_FILES` to `off` in Cloudflare (Workers, `ajinkyans`, Settings, Variables and Secrets) and in `apps/web/.dev.vars`. Photographs added after the backup have files and no record. Switch it on again when everything is back and its line in the log names no photograph you miss ([how it works](photo-copies.md#files-that-belong-to-no-photograph)).

1. **Get the backup.** Cloudflare, R2, `ajinkyans-backups`, folder `weekly`: download the newest file that is from before the damage.
2. **Make a new project** in Supabase with the region and the two ticks that [the database page](database.md#choosing-the-region) names. Save its database password in your password manager.
3. **Find two names.** Project Settings, General: the project's reference. Connect, Session pooler: the host, which ends in `.pooler.supabase.com`.
4. **Was a migration applied after the backup was made?** The pull requests say when. If so, take the 14 digits of the first such file in `supabase/migrations`.
5. **Restore**, in the project's folder in Terminal:

   ```sh
   pnpm --filter web restore:database -- --backup="$HOME/Downloads/<the file>" --host=<the host> --project=<the reference>
   ```

   With a migration from step 4, add `--applied-after=<its 14 digits>` at the end. It asks for the backup's passphrase, then for the new project's database password. It happens whole or not at all, so after a fault you can run it again.
6. **Read the table it prints.** Every `ok` must say `t`. The rows marked KEEP have no `t`; they show how many photographs came back.
7. **The settings that no backup holds:** [the ones that live only in the dashboard](database.md#settings-that-live-only-in-the-dashboard), and [sign-in](security-settings.md#sign-in-supabase-apple-and-google).
8. **Point the site at it:** the new address and keys in `apps/web/.dev.vars`, the new `SUPABASE_DB_URL` in GitHub's secrets, then deploy the site. Look at one profile and one photograph before telling members.
9. **Delete again who has left since.** A backup still holds the members who deleted their account after it was made. If the old project can still be opened, run `select id from auth.users;` in the SQL editor of both. An account in the new project whose number is not in the old one has left: delete it in the new project, under Authentication, Users. The rest goes with it. If the old project cannot be opened, look for members whose photographs all have no file, neither in live storage nor among the copies, and ask them before deleting anything. Members can also delete their account again themselves. Do this before step 10 and before telling members.
10. **Photographs** that are missing: [photograph copies](photo-copies.md#bringing-photographs-back), after this.

Everybody has to sign in again. What was added after the backup is gone: posts, tags and likes of up to a week. A photograph's files without a row are harmless.

## Why it works this way

Supabase owns part of what is in a backup and refuses to have it replaced, and a new project gives every new table to everybody until the migrations take that away. So the tables, row rules and rights come from `supabase/migrations`, and only the rows come from the backup: the sign-in accounts and the app's own tables.

## Tried

On 2026-12-27, with that day's backup, in an empty Postgres 17 of Supabase's own making on a Mac with no network. The restore took 2 seconds. Every table had as many rows as the backup, the sign-in accounts were there, and the fingerprints of all row rules, table rules, rights and functions were the same as the live database's. A visitor was refused every table that was tried, and a member could not delete a photograph. Try it again once a year, and after any change to `backup.yml`.
