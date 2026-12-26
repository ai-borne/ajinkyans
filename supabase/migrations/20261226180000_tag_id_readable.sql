-- Let members read a tag's id, so that adding school numbers to a posted photograph can be saved again.
--
-- WHY. The tag route asks which numbers were saved (#106), so that the member is told exactly that. The API adds the table's
-- primary key to whatever a write hands back, here photo_tags.id. Members had no right to read it, so the database refused
-- the whole save, and the member read "Could not tag". Numbers sent with a new photograph are saved without asking for them
-- back, and were not affected.
--
-- WHAT CHANGES. One right: signed-in members may read photo_tags.id. It is a random number for the tag, and says nothing of
-- anyone. The row rules still decide whose tags a member sees: a member who is not vouched for sees none.
--
-- WHAT DOES NOT CHANGE. No row, row rule, function, trigger or other right. Who added a tag, and when, stay unreadable.
--
-- APPLY ORDER. After 20261226120000_photo_tag_limit.sql. Run supabase/checks/20261226180000_tag_id_readable.pre.sql, then this
-- file, then supabase/checks/20261226180000_tag_id_readable.post.sql: every row ok, and the KEEP rows equal the pre-check's.
-- The app that needs it is live already, so tagging works from the moment this is applied, with nothing to deploy.
-- Safe to run twice. Undo: supabase/rollbacks/20261226180000_tag_id_readable.down.sql.

grant select (id) on table public.photo_tags to authenticated;
