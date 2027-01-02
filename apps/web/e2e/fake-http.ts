// What the parts of the fake backend pass to each other: one request already read, and one answer to send.
export type FakeRequest = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
  // The bearer token, which supabase-js fills with the member's session, or with the key when nobody is signed in.
  token: string | null;
};

/** No answer at all: the line is cut, or nothing ever comes. */
export type Quiet = "cut" | "silent";
export type FakeAnswer = { status: number; body: unknown; quiet?: Quiet };

export const answer = (status: number, body: unknown): FakeAnswer => ({ status, body });
export const noAnswer = (quiet: Quiet): FakeAnswer => ({ ...answer(0, null), quiet });
