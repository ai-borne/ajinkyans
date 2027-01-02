# Security settings that live outside the code

These settings are kept in the Cloudflare, Hostinger and GitHub dashboards. Nothing in git sets them, so they are written down here, so that a rebuild or a later session does not have to find them again. Per-domain Cloudflare protection (firewall, rate limit, TLS, mail records) is in [the first deploy runbook](first-deploy.md#protection-set-in-cloudflare), and is not repeated here.

This file holds settings and public values only. Never put a key, token or password in it: the repository is public.

Tagging is rate limited: the zone's one rate limit rule covers `/api/v1/photos/…/tags` (read back in the dashboard on 26 December 2026).

## Cloudflare account

| Setting | Value | Set |
|---|---|---|
| Workers spend limit | **Block usage at $10** a billing cycle, with an email alert at $5, both to the founder address | 22 Dec 2026 |
| Notifications, by email to the founder address | billing budget alert, HTTP DDoS attack alert, Advanced Certificate alert (the Free plan has no Universal SSL alert) | 22 Dec 2026 |
| Certificate Transparency alerts | on for both domains: an email whenever any authority issues a certificate for them | 22 Dec 2026 |
| Members | one, Super admin, with two-factor sign-in on. The mailbox behind it has two-step sign-in too. The second, empty login was deleted | checked 27 Dec 2026 |
| Email Address Obfuscation | on | left as it was |
| Bot Fight Mode | off on purpose, see [the first deploy runbook](first-deploy.md#protection-set-in-cloudflare) | left as it was |

**If the site stops serving for no clear reason, check the spend block first:** Cloudflare dashboard, Billing, Spend limits, Workers. Once Workers spend reaches $10 in a cycle, the Worker stops until the next cycle. Raise or remove the block there.

## Sentry

The settings of the project `ajinkyans`, and what keeps reports free of personal details, are in [the diagnostics runbook](diagnostics.md). One member, with two-factor sign-in on (read back 27 December 2026).

## Resend

One member, with multi-factor sign-in on (read back 27 December 2026). The app's key can only send mail.

## Google Cloud

The project behind Google sign-in has one member, the owner, and no service accounts (read back 27 December 2026).

## Sign-in: Supabase, Apple and Google

The Supabase organisation has one member, the owner, with multi-factor sign-in on. It has no access tokens and no connected apps (read back 27 December 2026).

Read back in the dashboards on 27 December 2026, unless a row says otherwise.

| Where | Setting | Value |
|---|---|---|
| Supabase, Sign In / Providers | Google | on |
| | Apple | on since 27 December 2026, when the live site began to offer it. Client IDs: `com.ajinkyans.app.web`. The phone app's `com.ajinkyans.app` is added when there is an app |
| | Email, phone, anonymous sign-ins and every other method | off. The app uses none of them, and each one left on is another way in |
| | Manual linking | on since 27 December 2026, for "Connect" in Settings. The database still refuses a second sign-in that the member did not ask for there |
| Supabase, Settings, Data API | "Automatically expose new tables" | on. The migrations take back what a new table should not give, and the tests start from the same default (`packages/core/src/supabase-defaults.ts`) |
| Supabase, Realtime | the service | on, and the app does not use it (read back 30 December 2026) |
| Supabase, URL Configuration | Site URL and redirect URLs | exact addresses, no `*`: see [the first deploy runbook](first-deploy.md) |
| Apple Developer | the account | belongs to another person, not to Sunil. If they leave or let it run out, Apple's sign-in stops: the key, the identifiers and the renewal below all hang on it |
| Apple, Identifiers | App ID | `com.ajinkyans.app`. It can never change once an app with it is in a store |
| | Services ID, for the website | `com.ajinkyans.app.web`, with the domains and return addresses of Supabase and of `ajinkyans.com/auth/apple/callback`, and no others |
| Apple, Keys | "Ajinkyans Sign in with Apple" | made on 27 December 2026. The key file is in Sunil's password manager and nowhere else |
| Apple, Services, email communication | `ajinkyans.com` and `send.ajinkyans.com` | registered, so that our emails reach members who hide their address |

### The sign-in service's own log

Supabase can write every sign-in and sign-out, with the email address, into a table of the database (`auth.audit_log_entries`). We want no such table of addresses, so the setting is off:

1. Supabase dashboard, the project, then **Authentication** on the left.
2. Under **Configuration**, open **Audit Logs**.
3. Switch **Write audit logs to the database** off, and save.
4. Load the page again and read the switch back.

Sign-ins then appear only in the dashboard's own logs, which Supabase keeps for a short time. Supabase never clears the table by itself. ([Supabase's page about it](https://supabase.com/docs/guides/auth/audit-logs).)

### Switching Apple's button off

1. Fast, with no deploy: Supabase, Authentication, Sign In / Providers, Apple, off. Nobody can sign in with Apple from that moment. The button still shows, and leads to a message that the sign-in did not finish.
2. To take the button away as well: `APPLE_SIGN_IN=off` in `apps/web/.dev.vars`, and deploy.

Members who signed up with Apple alone cannot sign in while it is off. Nothing of theirs is lost.

### Renewing Apple's secret

The secret is made from the key and works for at most six months. **The one made on 27 December 2026 must be replaced by 27 May 2027.** Once it has run out, nobody can sign in with Apple. Every deploy says how many days are left, and stops when none are.

1. Make a new secret from the key with the tool in [Supabase's Apple guide](https://supabase.com/docs/guides/auth/social-login/auth-apple), in your own browser.
2. Paste it in Supabase (Apple, Secret Key) and save.
3. Put the same one in `apps/web/.dev.vars` as `APPLE_CLIENT_SECRET`, and deploy. The site uses it to switch Apple's sign-in off when a member deletes their account.
4. Sign in with Apple once, and write the new date here.

### If the key may have leaked

1. Apple Developer, Certificates, Identifiers & Profiles, Keys, "Ajinkyans Sign in with Apple", Revoke. Every secret made from it stops working at once.
2. Make a new key for the same App ID, then renew the secret as above.
3. Members notice nothing but a pause in signing in with Apple: their accounts hang on the App ID and not on the key.

## HTTPS and HSTS (both domains)

- Always Use HTTPS is on. Plain `http://` answers with a permanent redirect.
- HSTS: `max-age` 6 months (15552000 seconds), include subdomains **off**, preload **off**, No-Sniff on.
- Browsers remember HSTS for the full 6 months, so it cannot be rolled back quickly. Keep the site on HTTPS. Turning on subdomains or preload is hard to undo, so do it only on purpose.

## DNSSEC (both domains)

Cloudflare signs both zones (algorithm 13, ECDSA P-256 with SHA-256). The matching DS record was added at Hostinger on 23 December 2026, after the 24-hour wait that followed the nameserver move.

| Domain | Key tag | Algorithm | Digest type | Digest |
|---|---|---|---|---|
| `ajinkyans.com` | 2371 | 13 | 2 (SHA-256) | `DFA46472826B4C1DF1C1DF5B54B2BF8B05C0F8E35E295DA6A356AC294B22C5A1` |
| `ajinkyans.in` | 2371 | 13 | 2 (SHA-256) | `17E864B26F96BCC9990497AD5703EEA9139124E07B2C97BA774C02561B768DF6` |

These are public: anyone can read them with `dig DS ajinkyans.com`.

**How it was checked.** Each value was compared with Cloudflare (DNS, Settings, DNSSEC, DS Record) before pressing Add at Hostinger. Afterwards Google Public DNS returned the DS record with the "authenticated data" flag for both domains, the `A` records of both validated, `https://ajinkyans.in` still redirected to `https://ajinkyans.com`, and the home page loaded.

**Where to change it.** Cloudflare: the zone, DNS, Settings, DNSSEC. Hostinger: the domain, DNS / Nameservers, DNSSEC.

**Before moving the nameservers or leaving Cloudflare:** delete the DS record at Hostinger first and wait a day. A DS record that no longer matches the zone's key makes the domain stop opening on every network that checks DNSSEC.

## Hostinger (registrar for both domains)

Read back on 27 December 2026:

- Two-factor sign-in is on. Hostinger offers codes by email only, so the security of that mailbox protects both domains.
- The account is shared with nobody, and there are no API tokens.
- Registrar lock and auto-renewal are on for `ajinkyans.com` and `ajinkyans.in`. Both are paid until 14 August 2029.
- Both domains publish SPF `v=spf1 -all` and DMARC `p=reject`. Resend signs the app's mail with DKIM for `ajinkyans.com`, and the domain is verified there. Every DNS record points to something that still exists.
- The account holds other domains too. Changes for this project touch these two only.

## GitHub (`ai-borne/ajinkyans`)

| Setting | Value |
|---|---|
| Ruleset "Protect main" | active: no deletion, no force push, a pull request and passing CI are required, nobody can bypass it |
| Secret scanning and push protection | on. A push that contains a recognised secret is blocked |
| Dependabot alerts and security updates | on. Its pull requests go through CI like any other |
| Two-factor sign-in | required for everyone in the organisation, with secure methods only. One member, no outside collaborators (27 December 2026) |
| Actions | the workflow token is read-only, and workflows cannot approve pull requests |

Read the first three back with `gh api repos/ai-borne/ajinkyans --jq .security_and_analysis` and `gh api repos/ai-borne/ajinkyans/rulesets`.
