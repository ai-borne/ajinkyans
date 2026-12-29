# The record of admin actions

The database keeps one line for each thing an admin does: who, what, on which item, and when. There is no screen for it. This page has the query that reads it.

## What gets a line

| `action` | What happened | `item_id` or `member` |
|---|---|---|
| `photo_released` | A held photograph was let through | the photograph |
| `photo_removed` | A photograph was taken down | the photograph |
| `post_removed` | A whole post was taken down | the post |
| `report_kept`, `report_removed` | Reports of a photograph were decided: it stays, or it was taken down | the photograph |
| `admin_added` | Somebody became an admin | the new admin |
| `vouching_on`, `vouching_off` | The vouching switch was turned | none |
| `tag_removed` | A tag was taken off a photograph that is not the admin's own, in the app. Not whose tag it was | the photograph |

One press leaves one line. A member who removes their own post, an admin who removes their own photograph, a tag they added, a tag of themselves or a tag on their own photograph, and the automatic photograph check leave none. Neither does a tag deleted by hand in the SQL editor.

`done_by` says how it was done: `admin` (in the app, and `admin` names them), `server` (the site itself, as when a founder signs in for the first time) or `by_hand` (in the Supabase SQL editor).

## Reading it

Supabase, SQL Editor. This only reads:

```sql
select a.happened_at at time zone 'Asia/Kolkata' as happened_in_india, a.action, a.done_by,
       admin.username as admin, a.item_id, member.username as member
from public.admin_actions a
left join public.profiles admin on admin.id = a.admin_id
left join public.profiles member on member.id = a.member_id
order by a.id desc
limit 100;
```

`admin` in `done_by` with no name beside it means that the admin has deleted their account since. The result names members: never paste it in the repository, an issue or a pull request.

## What keeps it honest

- The database writes each line itself, by triggers, so it is there whichever way the thing was done. The one exception is `tag_removed`, which `remove_tag()` writes: it is the only way the app has to remove a tag.
- Nobody can add, change or delete a line through the app or the API, and only admins can read it. By hand in the SQL editor a change or a deletion is refused as well. The post-check of the migration `20261230140000_admin_actions` only reads, so it can be run at any time to see that all of this is in place.
- A line is kept for 365 days. The site's daily job then has the database forget it. If that fails, Sentry writes [`AdminRecordError`](diagnostics.md#what-an-alert-means).
- When an account is deleted, its lines stay and its id is taken out of them.
- A line holds no name, email, caption or address.
