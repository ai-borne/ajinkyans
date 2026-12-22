# The first production deploy (results)

Deployed on 22 December 2026 from `74f3cbb`. Measured from a laptop in India, signed out, 12 runs each.

## The live site

Every signed-out check in step 9 of [the runbook](../runbooks/first-deploy.md) passed: pages, sign-in redirects, 401s, security headers, and one 308 from each other name.

## What was slow: the Worker ran in Marseille

This laptop's internet provider enters Cloudflare in Marseille (`MRS`) for sites on Cloudflare's Free plan, although it enters in Mumbai (`BOM`) for Cloudflare's own site. A Worker runs where the visitor enters, so every database call went from France to Mumbai and back.

| Page | First byte, new connection | First byte, open connection | Of which one database call |
|---|---|---|---|
| `/` | 654 ms | 315 ms | 128 ms |
| `/login` | 590 ms | 282 ms | 120 ms |
| `/archive` (sent to sign-in) | 571 ms | 286 ms | 116 ms |
| `/privacy` (no database call) | 453 ms | 165 ms | none |

All are medians. The round trip to the site was 125 ms, against 27 ms to Cloudflare's Mumbai location. The same database call took 50 to 70 ms from this laptop directly ([Fix 1](speed-fix-1-results.md)).

## The change

`placement: { region: "aws:ap-south-1" }` runs the Worker next to the database, wherever the visitor enters.

- **Gains:** a screen that makes several database calls one after another pays the long trip once, not once per call.
- **Costs:** for a visitor who enters far away, a page with no database call (`/privacy`, `/rules`) also makes the trip to Mumbai, so it may be slower than above. A visitor who enters in Mumbai is not affected.
- **Does not change:** where the visitor enters. The provider and Cloudflare's plan decide that.

The "after" numbers, the signed-in screens, an upload and the Worker's CPU time are not measured yet.
