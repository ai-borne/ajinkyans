import { expect } from "vitest";
import { ids, rows, type Scenario } from "./definer-harness";
import { call, probeFlags, probeProfiles } from "./definer-scenario-kit";

// Who a member is, whether the archive is open to them, and the functions that change either. Each name is a function
// the migration hardens. A "probe" is the same call as its honest twin, made after a probe setup in the session;
// hardened, the two must be indistinguishable.
const subjectState = `select (select count(*)::int from public.vouches where subject_id = '${ids.subject}') as vouches,
  (select status::text from public.profiles where id = '${ids.subject}') as status,
  (select role::text from public.profiles where id = '${ids.subject}') as role`;
const captainState = `select (select count(*)::int from public.batch_captains where passout_year = 2001) as captains,
  (select role::text from public.profiles where id = '${ids.member}') as role`;
const vouch = call(`select public.vouch_for($1, repeat('b', 40))`, [ids.subject]);
const promote = call(`select public.promote_founder($1)`, [ids.subject]);
const appoint = call(`select public.appoint_captain($1, 2001)`, [ids.member]);
const refused = (message: string, extra: object = {}) => ({ result: { error: expect.stringContaining(message) }, ...extra });
const swapSeed = `insert into batch_captains (passout_year, profile_id, appointed_by) values (2001, '${ids.member}', '${ids.admin}');
  select set_config('ajinkyans.privileged', '1', true); update profiles set role = 'captain' where id = '${ids.member}';`;
const swapState = `select (select role::text from public.profiles where id = '${ids.member}') as was,
  (select role::text from public.profiles where id = '${ids.victim}') as now,
  (select profile_id = '${ids.victim}' from public.batch_captains where passout_year = 2001) as seated`;
const answer = (fn: string) => call(`select public.${fn}() as v`);

export const probes: Scenario[] = [
  { name: "is_admin", actor: "member", act: answer("is_admin"), probe: probeProfiles("id uuid, status text, role text", `('${ids.member}', 'vouched', 'admin')`) },
  { name: "is_vouched", actor: "pending", act: answer("is_vouched"), probe: probeProfiles("id uuid, status text", `('${ids.pending}', 'vouched')`) },
  { name: "vouching_enabled", actor: "member", act: answer("vouching_enabled"), probe: probeFlags("vouching", false) },
  { name: "captain_review_enabled", actor: "member", act: answer("captain_review_enabled"), probe: probeFlags("captain_review", true) },
  {
    name: "vouch_for", actor: "pending", act: vouch, state: subjectState,
    probe: probeProfiles("id uuid, school_number text, status text", `('${ids.pending}', '1002', 'vouched'), ('${ids.subject}', '1003', 'pending')`),
  },
  { name: "promote_founder", actor: "service", role: "service_role", act: promote, state: subjectState, probe: probeProfiles("id uuid, status text, role text", `('${ids.subject}', 'pending', 'alumnus')`) },
  {
    name: "appoint_captain", actor: "member", act: appoint, state: captainState,
    probe: probeProfiles("id uuid, status text, role text", `('${ids.member}', 'vouched', 'admin')`),
  },
];

export const parity: Scenario[] = [
  { name: "is_admin", actor: "admin", act: answer("is_admin"), expect: { result: { value: [{ v: true }] } } },
  { name: "is_admin", actor: "member", act: answer("is_admin"), expect: { result: { value: [{ v: false }] } } },
  { name: "is_vouched", actor: "member", act: answer("is_vouched"), expect: { result: { value: [{ v: true }] } } },
  { name: "is_vouched", actor: "pending", act: answer("is_vouched"), expect: { result: { value: [{ v: false }] } } },
  { name: "vouching_enabled", actor: "member", act: answer("vouching_enabled"), expect: { result: { value: [{ v: true }] } } },
  { name: "captain_review_enabled", actor: "member", act: answer("captain_review_enabled"), expect: { result: { value: [{ v: false }] } } },
  { name: "vouch_for", actor: "member", act: vouch, state: subjectState, expect: { state: [{ vouches: 1, status: "vouched", role: "alumnus" }] } },
  { name: "promote_founder", actor: "service", role: "service_role", act: promote, state: subjectState, expect: { state: [{ vouches: 0, status: "vouched", role: "admin" }] } },
  { name: "appoint_captain", actor: "admin", act: appoint, state: captainState, expect: { state: [{ captains: 1, role: "captain" }] } },
  { name: "vouch_for", actor: "member", act: call(`select public.vouch_for($1, repeat('b', 40))`, [ids.member]), expect: refused("you cannot vouch for yourself") },
  { name: "vouch_for", actor: "member", act: call(`select public.vouch_for($1, 'short')`, [ids.subject]), expect: refused("invalid ip hash") },
  { name: "vouch_for", actor: "member", act: call(`select public.vouch_for($1, repeat('b', 40))`, [rows.spare]), expect: refused("profile not found") },
  { name: "vouch_for", actor: "member", act: call(`select public.vouch_for($1, repeat('b', 40))`, [ids.victim]), expect: refused("already vouched") },
  { name: "vouch_for", actor: "pending", act: vouch, expect: refused("only a vouched alumnus can vouch") },
  { name: "promote_founder", actor: "service", role: "service_role", act: call(`select public.promote_founder($1)`, [rows.spare]), expect: refused("profile not found") },
  { name: "appoint_captain", actor: "member", act: appoint, state: captainState, expect: refused("admin only", { state: [{ captains: 0, role: "alumnus" }] }) },
  { name: "appoint_captain", actor: "admin", act: call(`select public.appoint_captain($1, 1900)`, [ids.member]), expect: refused("invalid year") },
  { name: "appoint_captain", actor: "admin", act: call(`select public.appoint_captain($1, 2001)`, [ids.pending]), expect: refused("captain must be a vouched alumnus") },
  {
    name: "appoint_captain", actor: "admin", seed: swapSeed, act: call(`select public.appoint_captain($1, 2001)`, [ids.victim]),
    state: swapState, expect: { state: [{ was: "alumnus", now: "captain", seated: true }] },
  },
];
