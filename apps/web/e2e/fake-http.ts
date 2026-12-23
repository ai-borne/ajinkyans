// What the parts of the fake backend pass to each other: one request already read, and one answer to send.
export type FakeRequest = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
  // The bearer token, which supabase-js fills with the member's session, or with the key when nobody is signed in.
  token: string | null;
  // Asked by a page's own script, which always says where it comes from, and not by the app's server.
  fromPage: boolean;
};

export type FakeAnswer = { status: number; body: unknown };

export const answer = (status: number, body: unknown): FakeAnswer => ({ status, body });
