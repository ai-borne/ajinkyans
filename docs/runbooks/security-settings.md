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
| Members | one, Super admin, with two-factor sign-in on | checked 22 Dec 2026 |
| Email Address Obfuscation | on | left as it was |
| Bot Fight Mode | off on purpose, see [the first deploy runbook](first-deploy.md#protection-set-in-cloudflare) | left as it was |

**If the site stops serving for no clear reason, check the spend block first:** Cloudflare dashboard, Billing, Spend limits, Workers. Once Workers spend reaches $10 in a cycle, the Worker stops until the next cycle. Raise or remove the block there.

## Sentry

The settings of the project `ajinkyans`, and what keeps reports free of personal details, are in [the diagnostics runbook](diagnostics.md).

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

- Two-factor sign-in is on. Hostinger offers codes by email only, so the security of that mailbox protects both domains.
- Registrar lock is on for `ajinkyans.com` and `ajinkyans.in`.
- The account holds other domains too. Changes for this project touch these two only.

## GitHub (`ai-borne/ajinkyans`)

| Setting | Value |
|---|---|
| Ruleset "Protect main" | active: no deletion, no force push, a pull request and passing CI are required, nobody can bypass it |
| Secret scanning and push protection | on. A push that contains a recognised secret is blocked |
| Dependabot alerts and security updates | on. Its pull requests go through CI like any other |
| Actions | the workflow token is read-only, and workflows cannot approve pull requests |

Read the first three back with `gh api repos/ai-borne/ajinkyans --jq .security_and_analysis` and `gh api repos/ai-borne/ajinkyans/rulesets`.

## Still open

- The GitHub organisation does not require two-factor sign-in for members. There is one member today; turn it on before adding anyone.
- Multi-factor sign-in on Supabase and the second, empty Cloudflare login were left for Sunil on 22 December 2026. Record them here once done.
