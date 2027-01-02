import { vi } from "vitest";
import { ACCOUNTS, type FakeAccount } from "../e2e/fake-accounts";
import { answer, type FakeAnswer } from "../e2e/fake-http";
import { fakeAuth } from "../e2e/fake-auth";

// For the tests of signing out: the browser's jar of cookies, and the made-up sign-in service of the browser tests, which signs real
// tokens and knows when each sign-in began. The routes, the sign-in library and the cookies' names are the real ones.

export type Cookie = { value: string; options?: { httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string; maxAge?: number } };

/** Stands in for next/headers. */
export const jarOf = (cookies: Map<string, Cookie>) => ({
  get: (name: string) => (cookies.has(name) ? { name, value: cookies.get(name)!.value } : undefined),
  getAll: () => [...cookies].map(([name, { value }]) => ({ name, value })),
  set: (name: string, value: string, options?: Cookie["options"]) => (options?.maxAge === 0 ? cookies.delete(name) : cookies.set(name, { value, options })),
  delete: (name: string) => cookies.delete(name),
});

const PAGE = "<!doctype html><p>Made up: we will be back soon</p>";
/** How the service answers a sign-out, or the database the server's own question, when it does not do as it is asked. */
export const TROUBLE = {
  down: () => Response.json({}, { status: 503 }),
  broken: () => Response.json({}, { status: 500 }),
  refused: () => Response.json({ code: "42501", message: "denied" }, { status: 403 }),
  page: () => new Response(PAGE, { headers: { "content-type": "text/html" } }),
  empty: () => new Response(null, { status: 200 }),
  no: () => Response.json(false),
  unreachable: (): Response => {
    throw new TypeError("fetch failed");
  },
  silent: () => new Promise<Response>(() => undefined),
};
export type Trouble = keyof typeof TROUBLE;
const [LOGOUT, RENEW, END] = ["/auth/v1/logout", "/auth/v1/token", "/rest/v1/rpc/end_sign_ins"];

export function signOutWorld(cookies: Map<string, Cookie>) {
  const service = fakeAuth();
  const asked: { path: string; token: string | null }[] = [];
  const trouble: { logout: Trouble | null; renewal: Trouble | null; database: Trouble | null } = { logout: null, renewal: null, database: null };

  const toResponse = ({ status, body }: FakeAnswer) => (body === null ? new Response(null, { status }) : Response.json(body, { status }));
  async function fetched(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const request = new Request(input, init);
    const { pathname: path, search, searchParams: query } = new URL(request.url);
    const token = /^bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
    asked.push({ path: `${path}${search}`, token });
    const wrong = path === LOGOUT ? trouble.logout : path === RENEW ? trouble.renewal : path === END ? trouble.database : null;
    if (wrong) return TROUBLE[wrong]();
    const text = await request.text();
    return toResponse(service.handle({ method: request.method, path, query, body: text ? JSON.parse(text) : {}, token }) ?? answer(501, null));
  }
  vi.stubGlobal("fetch", vi.fn(fetched));

  /** Signs in on some device and gives back what that device then holds. */
  function signedIn({ email }: FakeAccount) {
    const { body } = service.handle({ method: "POST", path: "/auth/v1/token", query: new URLSearchParams({ grant_type: "password" }), body: { email }, token: null })!;
    const session = body as { access_token: string; refresh_token: string; user: { id: string } };
    const id = (JSON.parse(Buffer.from(session.access_token.split(".")[1]!, "base64url").toString()) as { session_id: string }).session_id;
    return { ...session, id };
  }
  type Session = ReturnType<typeof signedIn>;
  return {
    service,
    asked,
    trouble,
    signedIn,
    loggedOut: () => asked.filter(({ path }) => path.startsWith(LOGOUT)),
    /** Renews it, as the device that holds it does every hour. */
    renewed(session: Session): Session {
      const { body } = service.handle({ method: "POST", path: "/auth/v1/token", query: new URLSearchParams({ grant_type: "refresh_token" }), body: { refresh_token: session.refresh_token }, token: null })!;
      return { ...session, ...(body as object) };
    },
    /** Puts a sign-in into the browser as the sign-in library does: base64, in two parts. */
    hold(session: object): void {
      const whole = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
      cookies.set("sb-project-auth-token.0", { value: whole.slice(0, 900) }).set("sb-project-auth-token.1", { value: whole.slice(900) });
    },
  };
}

export const [MEMBER_HERE, SOMEBODY_ELSE] = [ACCOUNTS[0]!, ACCOUNTS[1]!];
