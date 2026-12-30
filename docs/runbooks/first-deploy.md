# The first production deploy

How `ajinkyans.com` goes live, in order, and how to undo each step. `apps/web/lib/production-config.test.ts` keeps this page in step with the code.

**Who does what.** Each step is marked:

- **[Claude]** runs from the terminal. Claude Code stops and asks Sunil before each `cf` or `psql` command, and refuses to run a deploy, `gh secret`, or `cf`'s deploy, delete and secret commands (`.claude/settings.json`).
- **[Chrome]** is clicks in a dashboard Sunil is already signed in to. Claude in Chrome can do them. It never types a password or a key.
- **[Sunil]** needs Sunil's own hands, because it involves a secret or the live deploy.
- **[Yes first]** does not start until Sunil has said yes to that step.

## What goes where

- Both domains are registered at Hostinger and stay there. Only their nameservers move, to Cloudflare. Nothing is hosted at Hostinger.
- The app is one Cloudflare Worker, `ajinkyans`, on Workers Paid (since 22 December 2026). Each request may use 30 seconds of CPU, the plan's default. The most it allows is 5 minutes, but the slowest request so far took 0.36 seconds, so a higher limit would only let a runaway or abusive request cost more.
- `https://ajinkyans.com` is the only address. `www.ajinkyans.com`, `ajinkyans.in` and `www.ajinkyans.in` answer with a permanent redirect to the same page there, and so does plain http (`apps/web/lib/site-origin.ts`).
- The deploy makes the DNS records and certificates for all four names. Do not add A or CNAME records by hand: a CNAME that already exists makes the deploy fail.
- The Worker has no `workers.dev` address.
- Both Cloudflare zones refuse anything older than TLS 1.2 (SSL/TLS, Edge Certificates, Minimum TLS Version; set on 22 December 2026). Cloudflare's default is 1.0.

## Before going live

### 1. Merge the deploy pull request — [Yes first]

The deploy command only deploys the newest commit of `main`.

### 2. Supabase sign-in addresses — [Chrome]

Supabase dashboard, project `Ajinkyans`, Authentication, URL Configuration:

1. Site URL `https://ajinkyans.com`. Save.
2. Redirect URLs, exactly these two:
   - `https://ajinkyans.com/auth/callback`
   - `https://ajinkyans.com/auth/connected`

No `*` in either, and no address on somebody's own computer: since 30 December 2026 nobody signs in at localhost. The first is for signing in, the second for connecting another sign-in in Settings. Supabase compares the whole address, and sign-in sends exactly these. A `*` would let a sign-in code be sent to an address nobody chose.

### 3. Google sign-in — [Chrome]

Google Cloud console, the project that holds the "Ajinkyans Supabase" OAuth client:

1. Google Auth Platform, Clients, "Ajinkyans Supabase". Authorized redirect URIs holds only the callback on [the database's project](database.md). Authorized JavaScript origins is not used and lists `https://ajinkyans.com` only: the browser goes to Supabase, which talks to Google, so the site's own address is never a Google origin or redirect. **Change nothing here** if that is what it shows.
2. Google Auth Platform, Audience. Publishing status must be **In production**. In "Testing", only listed test users can sign in. Press "Publish app" if needed. The app asks only for the name and email address, so Google needs no review for that.
3. Google Auth Platform, Branding. Home page `https://ajinkyans.com`, privacy policy `https://ajinkyans.com/privacy`, authorized domains `ajinkyans.com` and the database's project, nothing else. Do not upload a logo now: a logo starts a review.

### 4. Turnstile — [Chrome], only to check

Cloudflare dashboard, Turnstile, widget "Ajinkyans", Edit Widget, Hostname Management lists `ajinkyans.com` only. (Checked on 30 December 2026: it does.) The live Worker accepts a check made on `ajinkyans.com` only, whatever the widget lists. The other names redirect before any page is shown, so they need no entry.

### 5. A key for the weekly backup that reaches only the backups — [Sunil]

1. **[Chrome]** Cloudflare dashboard, R2 Object Storage, Overview, "Manage API tokens", "Create Account API token". Name `github-actions-backups-only` (the one in use since December 2026), permission **Object Read & Write**, "Apply to specific buckets only": `ajinkyans-backups`. Stop before "Create".
2. **[Sunil]** Press Create. The page shows an Access Key ID and a Secret Access Key once. In a terminal of your own, not through Claude Code, in this repository, run these, and paste each value when asked (it is not shown):

   ```sh
   gh secret set R2_ACCESS_KEY_ID
   gh secret set R2_SECRET_ACCESS_KEY
   ```

3. **[Claude]** Run the "Weekly database backup" workflow once and check that it succeeds.
4. **[Chrome]** Only after that, look at the older R2 tokens. Delete one only when it is known that neither the backup nor the repair command (`R2_*` in `apps/web/.dev.vars`) uses it.

### 6. Email — [Sunil], done on 23 December 2026

Tag emails are on. Without `RESEND_API_KEY` and `RESEND_FROM` the site works and sends none.

- **Resend:** domain `ajinkyans.com`, region Tokyo (`ap-northeast-1`), return path `send`; open tracking, click tracking and receiving off.
- **Key:** `ajinkyans-tag-email`, "Sending access", `ajinkyans.com` only. The sender is `Ajinkyans <archive@ajinkyans.com>`. Both are in `apps/web/.dev.vars` and went up with a deploy of `75c3fd6`.
- **DNS**, in the `ajinkyans.com` zone, all "DNS only". Resend asked for no SPF or MX record of its own: the two CNAMEs bring theirs.

  | Type | Name | Value |
  |---|---|---|
  | TXT | `resend._domainkey` | the DKIM key Resend shows for the domain |
  | CNAME | `send` | `send.forge.rmta.net` |
  | CNAME | `rsend` | `rsend-apne1.forge.rmta.net` |

- **Tested** on 23 December 2026 with one tag between two accounts: Resend showed "Delivered", the email reached the inbox, not spam, and its link opened the photograph.
- **Limits:** the Resend account also sends another project's mail, so the Free plan's 100 emails a day and 3,000 a month are shared. Do not change that project's domain or key.
- **A member switches tag emails off** in Settings, under Emails; the last line of each email links there. Blocking the person who tags stops theirs. The daily limits are in the database (`claim_tag_emails`), with the numbers in `packages/core/src/constants.ts`.

Undo: take the two `RESEND_` lines out of `apps/web/.dev.vars`, deploy again, and check that a new tag sends nothing. Then delete the key in Resend and, if wanted, the domain and the three records.

## Going live

### 7. Move the nameservers — [Yes first], then [Chrome]

Both zones are already in Cloudflare on the Free plan, waiting. Neither domain has an MX or TXT record, or DNSSEC, so no email or service depends on the old nameservers. Only Hostinger's parking page goes away. Until step 8 is done the domains show nothing.

For `ajinkyans.com`, then for `ajinkyans.in`:

1. Hostinger hPanel, Domains, Domain portfolio, Manage next to the domain.
2. DNS / Nameservers, Change nameservers, "Change nameservers" (custom).
3. Enter these two, clear any others, and save:
   - `amit.ns.cloudflare.com`
   - `ollie.ns.cloudflare.com`

Leave DNSSEC off at Hostinger.

**[Claude]** then asks Cloudflare to check again and waits until both zones say `active`. This usually takes minutes to a few hours, and can take 24.

Undo, at the same place: `ajinkyans.com` had `aurora.dns-parking.com` and `nebula.dns-parking.com`; `ajinkyans.in` had `byte.dns-parking.com` and `pixel.dns-parking.com`.

### 8. Deploy — [Yes first], then [Sunil]

Both zones must be `active` first: Cloudflare gives a Worker a domain only in an active zone. In a terminal, in this repository:

```sh
git switch main && git pull
pnpm install --frozen-lockfile
pnpm --filter web deploy:production                # checks only, sends nothing
pnpm --filter web deploy:production -- --deploy    # for real
```

Sunil runs it because it reads the secrets in `apps/web/.dev.vars`, which Claude may not read. It prints names, never values. It:

- refuses a folder that is not exactly the newest `main`;
- sends the secrets the Worker declares and nothing else, so no `R2_*` key can go;
- takes `SITE_URL`, `TURNSTILE_HOSTNAMES` and `SERVER_TIMING=off` from the code, not from the local file;
- sends the source maps to Sentry if `SENTRY_ORG` and `SENTRY_AUTH_TOKEN` are there, and stops if one is left among the files the site would serve ([diagnostics](diagnostics.md));
- refuses a missing secret, Turnstile's test keys, a short salt or a Supabase address that is not https.

**Do not open the site on a phone until it says "ready to open on phones".** Once the app is sent, the command checks the live site from this computer, every 5 seconds for up to 5 minutes or a little more:

- a made-up script name under `/_next/static/chunks/` must answer 404 with `no-store`, so that no phone can keep "not found";
- the login page must be the new version's;
- every script and stylesheet of the new version must answer 200, the login page's and the members' alike.

Three rounds in a row must be clean, because one place can answer from the old version and the new in turn. If the time runs out it stops with an error and lists what is wrong. It sees the site from where this computer enters Cloudflare, so a phone on another network may be a moment behind; reloading there is then enough.

The secrets go up with the app and not one at a time, because Cloudflare refuses a first deploy whose declared secrets are missing. To change one later, edit `.dev.vars` and run the same command.

The certificates take a few minutes. A security warning straight after the first deploy is normal; try again before changing anything.

### 9. Check the live site, signed out — [Claude]

| Address | Expected |
|---|---|
| `/`, `/login`, `/privacy`, `/rules` | 200, with the security headers. No `Server-Timing`: it is off on the live site |
| `/archive`, `/me`, `/settings`, `/review` | sent to sign-in, no member content |
| `/api/v1/photos/{any id}/image/thumb` | 401 |
| `/robots.txt`, `/manifest.webmanifest`, `/sw.js`, `/og.png` | 200 |
| `http://ajinkyans.com/login`, `https://www.ajinkyans.com/login`, `https://ajinkyans.in/login`, `https://www.ajinkyans.in/login` | one 308 to `https://ajinkyans.com/login` |

The last three letters of the `cf-ray` header are where the visitor entered Cloudflare (`BOM` is Mumbai, `MRS` is Marseille). The internet provider decides that, not the app.

### 10. Check it signed in — [Sunil]

1. Sign in with Google on a phone at `https://ajinkyans.com`, and open the Feed and one photograph.
2. Upload one real photograph.
3. Open `https://ajinkyans.in` and see it land on `ajinkyans.com`.

### 11. Measure — [Claude]

Against [Fix 1](../audits/speed-fix-1-results.md), [Fix 2](../audits/speed-fix-2-results.md), [Fix 3](../audits/speed-fix-3-results.md) and [Fix 4](../audits/speed-fix-4-results.md):

- first byte and `Server-Timing` of the landing page, signed out;
- first byte and database steps of each member screen;
- `r2-read;desc="binding"` on a thumbnail, against 212 ms;
- `r2-save` and `r2-write;desc="binding x3"` on the upload from step 10;
- the Worker's **CPU time**, which the plan limits to 30 seconds a request ([what the first day showed](../audits/first-deploy-results.md)).

The dashboard's Metrics page was empty on the first day: Cloudflare had recorded the requests under the name `__unknown__`, and the page looks for `ajinkyans`. The records can be read by version instead, from `apps/web`. Both commands only read, so Sunil can say yes when Claude Code asks:

```sh
pnpm exec cf workers versions list --worker ajinkyans    # the ids of the versions
pnpm exec cf sql query "SELECT status, cpuTimeUs, startupCpuTimeUs, httpResponseStatus FROM events.workersInvocations WHERE scriptVersion = '<version id>' ORDER BY timestamp LIMIT 5000" \
  --scope-account <account id> --time-since 2026-12-22T00:00:00Z --time-until 2026-12-23T00:00:00Z
```

Any `status` other than `success` or `clientDisconnected` needs a look. `exceededCpu` means that visitors saw an error.

## Protection set in Cloudflare

These live only in Cloudflare, not in the code. The two domains are on Cloudflare's Free plan for domains, which Workers Paid does not change.

| Setting | `ajinkyans.com` | `ajinkyans.in` |
|---|---|---|
| Cloudflare's own free firewall rules and DDoS protection | on (default) | on (default) |
| Block scanners asking for software this site does not run (`.php`, `/wp-`, `/.env`, `/.git` and the like) | on | on |
| `CLOSE THE SITE`: blocks everybody. Kept switched off, for [a bad day](bad-day.md) (27 December 2026) | there, off | not needed, it only redirects |
| Rate limit: 50 requests in 10 seconds from one address to sign-in, family links, uploads, vouches, shares, account deletion, and adding and removing tags (one address). Then blocked for 10 seconds. The Free plan allows one such rule | on | not needed, it only redirects |
| Minimum TLS 1.2, SSL mode "Full (strict)" | on | on |
| SPF `-all` and DMARC `p=reject` on the domain's name, so others cannot send mail in it. On `.com`, Resend is allowed through its own records (step 6) | on | on |
| Always Use HTTPS; HSTS for 6 months (subdomains and preload off) and No-Sniff | on | on |
| DNSSEC: Cloudflare signs, and the DS record is at Hostinger (23 December 2026) | on, checked | on, checked |
| Early Hints (26 December 2026), for speed and not protection | on | not needed, it only redirects |

- **DNSSEC** has been on since 23 December 2026. The DS values and how they were checked are in [security settings](security-settings.md). **Before ever moving the nameservers again, remove the DS record at Hostinger first and wait a day**, or the domain stops opening for many visitors.
- **Email:** Resend signs mail for `ajinkyans.com` and sends from its own subdomains, so the DMARC rule lets it through. Keep the records in step 6.
- **A new address that changes something or takes a secret link** belongs in the rate limit rule.
- **Early Hints** sends what a page's `Link` header names to every visitor of that address, before the app knows who they are. Today that is only the stylesheet. `apps/web/e2e/early-hints.spec.ts` fails if the header ever names a photograph. What it gained is in [the final proof](../audits/final-proof-results.md).
- **Left off on purpose:** Bot Fight Mode. Cloudflare says it may challenge API and mobile app traffic, and it cannot be given exceptions.

## If something is wrong after a deploy

- **A later deploy is bad:** Cloudflare dashboard, Workers & Pages, `ajinkyans`, Deployments, the previous version, Rollback. The database is not rolled back, so check first that the older app still fits it.
- **The first deploy is bad** and there is no earlier version: in the Worker's Settings, Domains & Routes, remove the four domains. The site is off within a minute. Deploying again puts them back.
- **"The live site is NOT ready" at the end of a deploy:** the new version was sent, and something it lists did not answer in time. Run the deploy command again. If the list says that a made-up script can be kept, or the same script stays missing, roll back as above: phones that open the site now may not be able to open it again.
- **"This page couldn't load" on a phone while a computer opens the site:** the phone may hold an old "not found" for a script, as on 25 December 2026. Clearing the site's data on that phone cures it, and signs it out. The mark on built file names (`apps/web/vite.site.ts`) cures every phone at once: change it and deploy.
- **"Authentication error [code: 10000]" near the end of a deploy:** nothing was changed on the live site. The Cloudflare sign-in lasts an hour and probably ran out on the way. Run the deploy command again. If it repeats, run `pnpm --filter web exec cf auth login --profile ajinkyans --force` first.
- **Hostinger's parking page still shows:** that network remembers the old nameservers, for up to a day after step 7. Try mobile data, or restart the router. Compare with `dig ajinkyans.com @1.1.1.1`.
- **Errors:** the Worker's Observability tab holds the app's own log lines and errors. Requests are deliberately not logged, because their addresses can hold a family link or a sign-in code. Do not turn invocation logs on.
