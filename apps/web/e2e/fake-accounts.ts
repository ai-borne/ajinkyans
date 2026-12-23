import type { Profile } from "@ajinkyans/core";
import { MEMBER, MEMBER_EMAIL, uuid } from "./fake-data.ts";

// Everyone who can sign in to the fake backend, by email: the member most tests are, an admin (for Review), someone waiting
// to be confirmed, someone who has signed in with Google and has no profile yet, a member for whom the server's own read
// of the photographs always fails, and one the server must ask about everything at once for (fake-together.ts). Nobody here is real.

export type FakeAccount = { id: string; email: string; profile: Profile | null };

export const ADMIN_EMAIL = "admin@example.org";
export const WAITING_EMAIL = "waiting@example.org";
export const NEWCOMER_EMAIL = "newcomer@example.org";
export const UNLUCKY_EMAIL = "unlucky@example.org";
export const UNLUCKY_ID = uuid(1, 7);
export const TOGETHER_EMAIL = "together@example.org";
export const TOGETHER_ID = uuid(1, 8);

const account = (email: string, id: string, changes: Partial<Profile> | null): FakeAccount => ({
  id,
  email,
  profile: changes && { ...MEMBER, ...changes, id },
});

export const ACCOUNTS: readonly FakeAccount[] = [
  account(MEMBER_EMAIL, MEMBER.id, {}),
  account(ADMIN_EMAIL, uuid(1, 4), { username: "Made Up Admin", school_number: "1100", role: "admin" }),
  account(WAITING_EMAIL, uuid(1, 5), { username: "Made Up Applicant", school_number: "1300", status: "pending" }),
  account(NEWCOMER_EMAIL, uuid(1, 6), null),
  account(UNLUCKY_EMAIL, UNLUCKY_ID, { username: "Made Up Unlucky", school_number: "1301" }),
  account(TOGETHER_EMAIL, TOGETHER_ID, { username: "Made Up Together", school_number: "1302" }),
];

export const profileOf = (id: string): Profile | null => ACCOUNTS.find((entry) => entry.id === id)?.profile ?? null;
