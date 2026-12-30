import type { Profile, SignInProvider } from "@ajinkyans/core";
import { MEMBER, MEMBER_EMAIL, uuid } from "./fake-data.ts";

// Everyone who can sign in to the fake backend, by email: the member most tests are, an admin (for Review), someone waiting
// to be confirmed, someone who has signed in with Google and has no profile yet, a member for whom the server's own read
// of the photographs always fails, one the server must ask about everything at once for (fake-together.ts),
// a member who has connected Apple beside Google, and one whose sign-outs the sign-in service does not answer the first time. Nobody here is real.

export type FakeAccount = { id: string; email: string; profile: Profile | null; signIns: readonly SignInProvider[] };

export const ADMIN_EMAIL = "admin@example.org";
export const WAITING_EMAIL = "waiting@example.org";
export const NEWCOMER_EMAIL = "newcomer@example.org";
export const UNLUCKY_EMAIL = "unlucky@example.org";
export const UNLUCKY_ID = uuid(1, 7);
export const TOGETHER_EMAIL = "together@example.org";
export const TOGETHER_ID = uuid(1, 8);
export const APPLE_EMAIL = "apple@example.org";
export const UNANSWERED_EMAIL = "unanswered@example.org";

const account = (email: string, id: string, changes: Partial<Profile> | null, signIns: readonly SignInProvider[] = ["google"]): FakeAccount => ({
  id,
  email,
  profile: changes && { ...MEMBER, ...changes, id },
  signIns,
});

export const ACCOUNTS: readonly FakeAccount[] = [
  account(MEMBER_EMAIL, MEMBER.id, {}),
  account(ADMIN_EMAIL, uuid(1, 4), { username: "Made Up Admin", school_number: "1100", role: "admin" }),
  account(WAITING_EMAIL, uuid(1, 5), { username: "Made Up Applicant", school_number: "1300", status: "pending" }),
  account(NEWCOMER_EMAIL, uuid(1, 6), null),
  account(UNLUCKY_EMAIL, UNLUCKY_ID, { username: "Made Up Unlucky", school_number: "1301" }),
  account(TOGETHER_EMAIL, TOGETHER_ID, { username: "Made Up Together", school_number: "1302" }),
  account(APPLE_EMAIL, uuid(1, 9), { username: "Made Up Apple", school_number: "1303" }, ["google", "apple"]),
  account(UNANSWERED_EMAIL, uuid(1, 10), { username: "Made Up Unanswered", school_number: "1304" }),
];

export const profileOf = (id: string): Profile | null => ACCOUNTS.find((entry) => entry.id === id)?.profile ?? null;
