-- READ-ONLY pre-check for 20261227180000_clean_text.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Row 4 false: some saved text would be tidied. It says how many, and what each would become. Row 5 false: some saved name breaks the
-- app's rule, and the migration would stop. Nothing is decided for a member: both wait for Sunil's yes.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph or a profile saved between the two runs
-- changes them, so apply soon after this).
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  -- The cleaner is not in the database yet, so its lists and steps are here as well. A test holds the two alike.
  lists as (
    select '\u000B-\u000D\u0085\u2028-\u2029' as line_ends,
           '\u0009\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000' as spaces,
           '\u0001-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\u061C\u200E-\u200F\u202A-\u202E\u2066-\u2069\u00AD\u034F'
           '\u115F-\u1160\u17B4-\u17B5\u180E\u200B\u2060-\u2065\u206A-\u206F\u2800\u3164\uFEFF\uFFA0\uFFF0-\uFFFC'
           '\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\u180B-\u180D\u180F\uFE00-\uFE0D\U000E0000-\U000E0FFF\uFDD0-\uFDEF'
           '\uFFFE-\uFFFF' as hidden,
           '\u00A9\u00AE\u203C\u2049\u2122\u2139\u2190-\u21FF\u2300-\u2328\u232B-\u23FF\u24C2\u25A0-\u27BF\u2900-\u297F'
           '\u2B00-\u2BFF\u3030\u303D\u3297\u3299\U0001F000-\U0001FAFF' as pictures,
           '\u0620-\u064A\u066E-\u066F\u0671-\u06D3\u06D5\u06E5-\u06E6\u06EE-\u06EF\u06FA-\u06FC\u06FF\u0750-\u077F'
           '\u08A0-\u08C9\u0903-\u0939\u093B\u093D-\u0940\u0949-\u094C\u094E-\u0950\u0958-\u0961\u0971-\u0980\u0982-\u09B9'
           '\u09BD-\u09C0\u09C7-\u09CC\u09CE-\u09E1\u09F0-\u09F1\u09FC\u0A03-\u0A39\u0A3E-\u0A40\u0A59-\u0A5E\u0A72-\u0A74'
           '\u0A83-\u0AB9\u0ABD-\u0AC0\u0AC9-\u0ACC\u0AD0-\u0AE1\u0AF9\u0B02-\u0B39\u0B3D-\u0B3E\u0B40\u0B47-\u0B4C'
           '\u0B57-\u0B61\u0B71\u0B83-\u0BBF\u0BC1-\u0BCC\u0BD0-\u0BD7\u0C01-\u0C03\u0C05-\u0C39\u0C3D\u0C41-\u0C44'
           '\u0C58-\u0C61\u0C80\u0C82-\u0C83\u0C85-\u0CB9\u0CBD-\u0CBE\u0CC0-\u0CC4\u0CC7-\u0CCB\u0CD5-\u0CE1\u0CF1-\u0CF3'
           '\u0D02-\u0D3A\u0D3D-\u0D40\u0D46-\u0D4C\u0D4E\u0D54-\u0D57\u0D5F-\u0D61\u0D7A-\u0D7F\u0D82-\u0DC6\u0DCF-\u0DD1'
           '\u0DD8-\u0DDF\u0DF2-\u0DF3' as letters,
           '\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D\u0DCA' as signs,
           '\u0300-\u034E\u0350-\u036F\u0483-\u0489\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7\u0610-\u061A'
           '\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06E8\u06EA-\u06ED\u0711\u0730-\u074A\u07A6-\u07B0'
           '\u07EB-\u07F3\u07FD\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D\u0859-\u085B\u0897-\u089F\u08CA-\u08E1'
           '\u08E3-\u0902\u093A\u093C\u0941-\u0948\u094D\u0951-\u0957\u0962-\u0963\u0981\u09BC\u09C1-\u09C4\u09CD'
           '\u09E2-\u09E3\u09FE\u0A01-\u0A02\u0A3C\u0A41-\u0A42\u0A47-\u0A48\u0A4B-\u0A4D\u0A51\u0A70-\u0A71\u0A75'
           '\u0A81-\u0A82\u0ABC\u0AC1-\u0AC5\u0AC7-\u0AC8\u0ACD\u0AE2-\u0AE3\u0AFA-\u0AFF\u0B01\u0B3C\u0B3F\u0B41-\u0B44'
           '\u0B4D\u0B55-\u0B56\u0B62-\u0B63\u0B82\u0BC0\u0BCD\u0C00\u0C04\u0C3C\u0C3E-\u0C40\u0C46-\u0C48\u0C4A-\u0C4D'
           '\u0C55-\u0C56\u0C62-\u0C63\u0C81\u0CBC\u0CBF\u0CC6\u0CCC-\u0CCD\u0CE2-\u0CE3\u0D00-\u0D01\u0D3B-\u0D3C'
           '\u0D41-\u0D44\u0D4D\u0D62-\u0D63\u0D81\u0DCA\u0DD2-\u0DD4\u0DD6\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0EB1'
           '\u0EB4-\u0EBC\u0EC8-\u0ECE\u0F18-\u0F19\u0F35\u0F37\u0F39\u0F71-\u0F7E\u0F80-\u0F84\u0F86-\u0F87\u0F8D-\u0F97'
           '\u0F99-\u0FBC\u0FC6\u102D-\u1030\u1032-\u1037\u1039-\u103A\u103D-\u103E\u1058-\u1059\u105E-\u1060\u1071-\u1074'
           '\u1082\u1085-\u1086\u108D\u109D\u135D-\u135F\u1712-\u1715\u1732-\u1734\u1752-\u1753\u1772-\u1773\u17B7-\u17BD'
           '\u17C6\u17C9-\u17D3\u17DD\u1885-\u1886\u18A9\u1920-\u1922\u1927-\u1928\u1932\u1939-\u193B\u1A17-\u1A18\u1A1B'
           '\u1A56\u1A58-\u1A5E\u1A60\u1A62\u1A65-\u1A6C\u1A73-\u1A7C\u1A7F\u1AB0-\u1ACE\u1B00-\u1B03\u1B34\u1B36-\u1B3A'
           '\u1B3C\u1B42\u1B44\u1B6B-\u1B73\u1B80-\u1B81\u1BA2-\u1BA5\u1BA8-\u1BAD\u1BE6\u1BE8-\u1BE9\u1BED\u1BEF-\u1BF3'
           '\u1C2C-\u1C33\u1C36-\u1C37\u1CD0-\u1CD2\u1CD4-\u1CE0\u1CE2-\u1CE8\u1CED\u1CF4\u1CF8-\u1CF9\u1DC0-\u1DFF'
           '\u20D0-\u20F0\u2CEF-\u2CF1\u2D7F\u2DE0-\u2DFF\u302A-\u302F\u3099-\u309A\uA66F-\uA672\uA674-\uA67D\uA69E-\uA69F'
           '\uA6F0-\uA6F1\uA802\uA806\uA80B\uA825-\uA826\uA82C\uA8C4-\uA8C5\uA8E0-\uA8F1\uA8FF\uA926-\uA92D\uA947-\uA951'
           '\uA953\uA980-\uA982\uA9B3\uA9B6-\uA9B9\uA9BC-\uA9BD\uA9C0\uA9E5\uAA29-\uAA2E\uAA31-\uAA32\uAA35-\uAA36\uAA43'
           '\uAA4C\uAA7C\uAAB0\uAAB2-\uAAB4\uAAB7-\uAAB8\uAABE-\uAABF\uAAC1\uAAEC-\uAAED\uAAF6\uABE5\uABE8\uABED\uFB1E'
           '\uFE20-\uFE2F\U000101FD\U000102E0\U00010376-\U0001037A\U00010A01-\U00010A03\U00010A05-\U00010A06'
           '\U00010A0C-\U00010A0F\U00010A38-\U00010A3A\U00010A3F\U00010AE5-\U00010AE6\U00010D24-\U00010D27'
           '\U00010D69-\U00010D6D\U00010EAB-\U00010EAC\U00010EFC-\U00010EFF\U00010F46-\U00010F50\U00010F82-\U00010F85'
           '\U00011001\U00011038-\U00011046\U00011070\U00011073-\U00011074\U0001107F-\U00011081\U000110B3-\U000110B6'
           '\U000110B9-\U000110BA\U000110C2\U00011100-\U00011102\U00011127-\U0001112B\U0001112D-\U00011134\U00011173'
           '\U00011180-\U00011181\U000111B6-\U000111BE\U000111C0\U000111C9-\U000111CC\U000111CF\U0001122F-\U00011231'
           '\U00011234-\U00011237\U0001123E\U00011241\U000112DF\U000112E3-\U000112EA\U00011300-\U00011301'
           '\U0001133B-\U0001133C\U00011340\U0001134D\U00011366-\U0001136C\U00011370-\U00011374\U000113BB-\U000113C0'
           '\U000113CE-\U000113D0\U000113D2\U000113E1-\U000113E2\U00011438-\U0001143F\U00011442-\U00011444\U00011446'
           '\U0001145E\U000114B3-\U000114B8\U000114BA\U000114BF-\U000114C0\U000114C2-\U000114C3\U000115B2-\U000115B5'
           '\U000115BC-\U000115BD\U000115BF-\U000115C0\U000115DC-\U000115DD\U00011633-\U0001163A\U0001163D'
           '\U0001163F-\U00011640\U000116AB\U000116AD\U000116B0-\U000116B7\U0001171D\U0001171F\U00011722-\U00011725'
           '\U00011727-\U0001172B\U0001182F-\U00011837\U00011839-\U0001183A\U0001193B-\U0001193E\U00011943'
           '\U000119D4-\U000119D7\U000119DA-\U000119DB\U000119E0\U00011A01-\U00011A0A\U00011A33-\U00011A38'
           '\U00011A3B-\U00011A3E\U00011A47\U00011A51-\U00011A56\U00011A59-\U00011A5B\U00011A8A-\U00011A96'
           '\U00011A98-\U00011A99\U00011C30-\U00011C36\U00011C38-\U00011C3D\U00011C3F\U00011C92-\U00011CA7'
           '\U00011CAA-\U00011CB0\U00011CB2-\U00011CB3\U00011CB5-\U00011CB6\U00011D31-\U00011D36\U00011D3A'
           '\U00011D3C-\U00011D3D\U00011D3F-\U00011D45\U00011D47\U00011D90-\U00011D91\U00011D95\U00011D97'
           '\U00011EF3-\U00011EF4\U00011F00-\U00011F01\U00011F36-\U00011F3A\U00011F40-\U00011F42\U00011F5A\U00013440'
           '\U00013447-\U00013455\U0001611E-\U00016129\U0001612D-\U0001612F\U00016AF0-\U00016AF4\U00016B30-\U00016B36'
           '\U00016F4F\U00016F8F-\U00016F92\U00016FE4\U00016FF0-\U00016FF1\U0001BC9D-\U0001BC9E\U0001CF00-\U0001CF2D'
           '\U0001CF30-\U0001CF46\U0001D165-\U0001D169\U0001D16D-\U0001D172\U0001D17B-\U0001D182\U0001D185-\U0001D18B'
           '\U0001D1AA-\U0001D1AD\U0001D242-\U0001D244\U0001DA00-\U0001DA36\U0001DA3B-\U0001DA6C\U0001DA75\U0001DA84'
           '\U0001DA9B-\U0001DA9F\U0001DAA1-\U0001DAAF\U0001E000-\U0001E006\U0001E008-\U0001E018\U0001E01B-\U0001E021'
           '\U0001E023-\U0001E024\U0001E026-\U0001E02A\U0001E08F\U0001E130-\U0001E136\U0001E2AE\U0001E2EC-\U0001E2EF'
           '\U0001E4EC-\U0001E4EF\U0001E5EE-\U0001E5EF\U0001E8D0-\U0001E8D6\U0001E944-\U0001E94A' as marks,
           '\U0001F3F4\U000E0067\U000E0062(?:\U000E0065\U000E006E\U000E0067|\U000E0073\U000E0063\U000E0074|\U000E0077\U000E006C\U000E0073)\U000E007F' as flag
  ),
  texts (kind, id, typed) as (
    select 'caption', id, caption from public.posts where caption is not null
    union all select 'city', id, city from public.profiles where city is not null
    union all select 'profession', id, profession from public.profiles where profession is not null
    union all select 'report note', id, note from public.photo_reports where note is not null
  ),
  tidied as (
    select kind, id, typed, nullif(btrim(s9.t, E' \n'), '') as saved
    from texts cross join lists
    cross join lateral (select regexp_replace(left(typed, 10000), '\r\n|[' || line_ends || ']', E'\n', 'g') as t) s1
    cross join lateral (select regexp_replace(s1.t, '[' || spaces || ']', ' ', 'g') as t) s2
    cross join lateral (select regexp_replace(s2.t, '(' || flag || ')|[' || hidden || ']', '\1', 'g') as t) s3
    cross join lateral (select regexp_replace(s3.t, '([\u200C\u200D])[\u200C\u200D]+', '\1', 'g') as t) s4
    cross join lateral (select regexp_replace(s4.t,
      '([' || letters || '][' || marks || ']*[\u200C\u200D](?=[' || signs || ']?[' || letters || '])'
        || '|[' || pictures || ']\uFE0F?\u200D(?=[' || pictures || '])'
        || '|[' || pictures || '][\uFE0E\uFE0F]'
        || '|[0-9#*]\uFE0F(?=\u20E3))'
        || '|[\u200C\u200D\uFE0E\uFE0F]', '\1', 'g') as t) s5
    cross join lateral (select normalize(regexp_replace(s5.t, '([' || marks || ']{4})[' || marks || ']+', '\1', 'g'), NFC) as t) s6
    cross join lateral (select regexp_replace(s6.t, '([' || marks || ']{4})[' || marks || ']+', '\1', 'g') as t) s7
    cross join lateral (select regexp_replace(s7.t, '\n(?: *\n){2,}', E'\n\n', 'g') as t) s9
  ),
  untidy as (select * from tidied where saved is distinct from typed),
  names as (select id, username from public.profiles where not (username collate "C" ~ '^[A-Za-z0-9]([A-Za-z0-9 .''-]*[A-Za-z0-9.''-])?$')),
  shape as (
    select (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy) as row_rules,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conname <> 'profiles_username_letters') as table_rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not in ('clean_text', 'clean_member_text')) as functions
  )
select * from (
  select 1 as n, 'nothing of this change is there yet' as "check",
         to_regprocedure('public.clean_text(text)') is null and to_regprocedure('public.clean_member_text()') is null
           and not exists (select 1 from pg_trigger where tgname in ('posts_clean_text', 'profiles_clean_text', 'photo_reports_clean_text'))
           and not exists (select 1 from pg_constraint where conname = 'profiles_username_letters') as ok,
         'two functions, three triggers, one rule' as detail
  union all
  select 2, 'the triggers on posts, profiles and reports are the ones the repository knows, and they are on',
         (select coalesce(string_agg(tgrelid::regclass::text || ' ' || tgname || ' ' || tgenabled::text, ', ' order by (tgrelid::regclass::text || ' ' || tgname) collate "C"), 'none')
          from pg_trigger where tgrelid in ('public.posts'::regclass, 'public.profiles'::regclass, 'public.photo_reports'::regclass) and not tgisinternal)
           = 'photo_reports photo_reports_cap O, photo_reports photo_reports_note O, profiles profiles_account_deletion O, profiles profiles_lock O',
         (select coalesce(string_agg(tgrelid::regclass::text || ' ' || tgname || ' ' || tgenabled::text, ', ' order by (tgrelid::regclass::text || ' ' || tgname) collate "C"), 'none')
          from pg_trigger where tgrelid in ('public.posts'::regclass, 'public.profiles'::regclass, 'public.photo_reports'::regclass) and not tgisinternal)
  union all
  select 3, 'the database keeps text as UTF-8, which the standard form needs', getdatabaseencoding() = 'UTF8', getdatabaseencoding()::text
  union all
  select 4, 'every saved caption, city, profession and report note is tidy already', not exists (select 1 from untidy),
         (select count(*) from untidy) || ' to tidy'
           || coalesce(': ' || (select string_agg(kind || ' ' || id || ': ' || char_length(typed) || ' characters become ' || coalesce(char_length(saved) || ', "' || saved || '"', 'none'), '; ')
                        from (select * from untidy order by kind, id limit 50) some_untidy), '')
  union all
  select 5, 'every saved name follows the app''s rule', not exists (select 1 from names),
         (select count(*) from names) || ' that do not'
           || coalesce(': ' || (select string_agg(id || ': "' || username || '"', '; ') from (select * from names order by id limit 50) some_names), '')
  union all
  select 6, 'KEEP: every text and name that is saved', null::boolean,
         (select 'texts=' || count(*) || ' ' || md5(coalesce(string_agg(kind || id::text || typed, ';' order by kind, id), '')) from texts)
           || (select ' names=' || count(*) || ' ' || md5(coalesce(string_agg(id::text || username, ';' order by id), '')) from public.profiles)
  union all
  select 7, 'KEEP: every row rule, table rule, right and function that was there', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
