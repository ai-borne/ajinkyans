# The database

Where the database lives, and how to rebuild it. `apps/web/lib/database-home.test.ts` keeps the rest of the repo in step with the facts below, so change them here first.

## Facts

- Project name: `Ajinkyans`
- Project ref: `flgsjeiburdpmwuennoa`
- Region: `ap-south-1`
- Postgres major version: `17`
- Plan: Free (no automatic backups, pauses after 7 days of no traffic; see the README)
- Session pooler host (IPv4, port 5432, used by the backup job and by `psql`): `aws-0-ap-south-1.pooler.supabase.com`, user `postgres.<project ref>`

The project was moved from Sydney (`ap-southeast-2`) on 2026-12-21, because every Supabase call from India paid about 270 ms of travel. The old Sydney project, `Ajinkyans-Supabase`, was deleted on 2026-12-21 after the weekly backup ran successfully against Mumbai. There is no rollback to Sydney; to go back in time, restore a backup from the private `ajinkyans-backups` bucket into a new project ([restoring the database](restore-database.md)).

## Choosing the region

Pick the region by its code, never by "Auto" or a continent. On the "Create a new project" page, press "Need a specific region?" and choose **South Asia (Mumbai) `ap-south-1`**. Read the region back on the page before pressing Create. A region cannot be changed afterwards; the only way to move is a new project.

Tick both "Grant API access to new tables automatically" and "Enable RLS on new tables automatically". The migrations and the tests assume Supabase's default grants (`packages/core/src/supabase-defaults.ts`).

## Rebuilding the schema

Apply every file in `supabase/migrations`, in file-name order, to an empty project. For each migration that has a check, run `supabase/checks/<name>.pre.sql` first and `<name>.post.sql` after, and read the `ok` rows. Two rows say `false` on an empty database and are expected: "there is at least one admin" (until the first member signs in), and row 6 of the `20261220140000_share_link_expiry` post-check, which `20261220160000_glance_read_only` repairs. The post-checks of earlier migrations that read `archive_glance` or `glance_photos` only hold until `20261224090000_remove_archive_link` removes both; run each check right after its own migration, not later.

```sh
export PGSSLMODE=require
read -r -s -p "Database password: " PGPASSWORD; export PGPASSWORD
for file in supabase/migrations/*.sql; do
  psql -X -q -h aws-0-ap-south-1.pooler.supabase.com -p 5432 -U "postgres.<project ref>" -d postgres \
    -v ON_ERROR_STOP=1 -1 -f "$file" || break
done
```

Sunil runs this in a terminal, because it asks for the password. When Claude Code applies a single migration or check instead, it stops and asks before each command with `psql` in it (`.claude/settings.json`). Say yes only if the command names the file you agreed to. Claude Code may not open `~/.pgpass`, where `psql` can find the password by itself.

Compare a new project with an old one by running the same read-only query on both, hashing columns, constraints, indexes, policies, functions with their grants, triggers, table and column rights, default grants and flags, and comparing the hashes.

## Settings that live only in the dashboard

- Authentication, Sign In / Providers: Google on, with the same Client ID, "Skip nonce checks" off, "Allow users without an email" off. "Allow new users to sign up" and "Confirm email" on. Which other ways to sign in are on, and why, is in [the security settings](security-settings.md#sign-in-supabase-apple-and-google).
- Authentication, URL Configuration: Site URL `https://ajinkyans.com`; redirect URLs `https://ajinkyans.com/auth/callback` and `https://ajinkyans.com/auth/connected` (exact, with no `*` and none at localhost: step 2 of [the first deploy](first-deploy.md)).
- Google Cloud, the "Ajinkyans Supabase" OAuth client: only the project's `https://<project ref>.supabase.co/auth/v1/callback` is listed under Authorized redirect URIs (remove the old project's when a project is deleted). Google never shows an existing client secret, so a new project needs a new secret added there; delete the secret the old project used once nothing needs it.
- Settings, Integrations, GitHub: **not connected**, since 2026-12-27. The migrations are applied by hand, and the integration has no record of the ones already applied.

## Secrets (names only, never values)

| Where | Names |
|---|---|
| `apps/web/.dev.vars` and the Worker | `SUPABASE_URL`, `SUPABASE_ANON_KEY` (the publishable key), `SUPABASE_SERVICE_ROLE_KEY` (the secret key) |
| GitHub, Settings, Secrets, Actions | `SUPABASE_DB_URL` (the session pooler address with the database password) |

The code treats `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` as opaque strings, so the new `sb_publishable_` and `sb_secret_` keys work in place of the old JWT keys. Legacy keys are retired in early 2027.

## The photograph storage

Photographs live in the Cloudflare R2 bucket `ajinkyans-photos` under `photos/<photo id>/`. One bucket serves whichever database the Worker points at, so never empty it while a database row still names a file in it. Every photograph has locked copies in a second bucket: [photograph copies](photo-copies.md).
