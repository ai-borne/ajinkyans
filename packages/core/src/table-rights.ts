// Test support: every right anyone but the owner holds on one table or sequence, as Postgres writes it (r read, a add,
// w change, d remove, D empty, x reference, t trigger, m maintain; U use, for a sequence). The table-wide rights come
// first, then " | ", then each column's rights by column name and then by role. Shared by every test that checks grants.
export const tableRightsSql = (relation: string) => `
  select coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                   from pg_class c, unnest(coalesce(c.relacl, '{}')) r
                   where c.oid = '${relation}'::regclass and split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)), '')
         || ' | ' ||
         coalesce((select string_agg(a.attname || ' ' || split_part(r::text, '/', 1), ' ' order by a.attname, r::text)
                   from pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
                   where a.attrelid = '${relation}'::regclass and a.attnum > 0 and not a.attisdropped), '') as rights`;
