import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { profileRoles } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { POST } from "./route";

// The real route and the real release logic, with only the sign-in and the database client made up.
// This pins that the server itself refuses everyone but an admin, not just the screen.
let role: string | null = "admin";
let rows: { id: string }[] = [{ id: "ok" }];
let updates: unknown[] = [];
let tables: string[] = [];
let functions: string[] = [];
let signedIn = true;
const emailed = vi.hoisted(() => vi.fn(async (_service: unknown, _env: unknown, _job: unknown) => undefined));

vi.mock("@/lib/env", () => ({ workerEnv: () => ({}), siteUrl: () => "https://example.test" }));
vi.mock("@/lib/tag-email-service", () => ({ tagEmailService: () => "the server's own client" }));
vi.mock("@/lib/tags", () => ({ deliverTagEmails: emailed }));
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  authedClient: async () => {
    if (!signedIn) return { error: Response.json({ error: "sign in" }, { status: 401 }) };
    const client = {
      rpc: async (name: string) => {
        functions.push(name);
        return { data: null, error: null };
      },
      from(table: string) {
        tables.push(table);
        if (table === "profiles") {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: role === null ? null : { role }, error: null }) }) }) };
        }
        return {
          update: (values: unknown) => {
            updates.push(values);
            return { eq: () => ({ select: async () => ({ data: rows, error: null }) }) };
          },
        };
      },
    };
    return { client, userId: "u1", email: null };
  },
}));

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

function call(photoId = id) {
  return POST(new Request(`http://localhost/api/v1/photos/${photoId}/allow`, { method: "POST" }), { params: Promise.resolve({ id: photoId }) });
}

beforeEach(() => {
  role = "admin";
  rows = [{ id }];
  updates = [];
  tables = [];
  functions = [];
  signedIn = true;
});
afterEach(() => vi.clearAllMocks());

describe("allow route", () => {
  it("lets an admin release a held photograph, asking the database for no setting", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(updates).toEqual([{ moderation_status: "clear" }]);
    expect(functions).toEqual([]);
  });

  it("then sends the tag emails that waited for it, and none for a photograph that was not let through", async () => {
    await call();
    expect(emailed.mock.calls).toEqual([["the server's own client", {}, { photoId: id, site: "https://example.test" }]]);
    emailed.mockClear();
    rows = [];
    await call();
    role = "alumnus";
    await call();
    expect(emailed).not.toHaveBeenCalled();
  });

  it("refuses every other role on the server, a former batch role included, and never touches the photograph", async () => {
    for (const other of profileRoles.filter((value) => value !== "admin")) {
      role = other;
      const response = await call();
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: apiErrors.cannotAllow });
    }
    expect(updates).toEqual([]);
    expect(tables).not.toContain("photos");
  });

  it("refuses a member whose role cannot be read", async () => {
    role = null;
    expect((await call()).status).toBe(403);
    expect(updates).toEqual([]);
  });

  it("answers 404 for an id that is not an id, and 401 when nobody is signed in, before looking at any role", async () => {
    expect((await call("not-an-id")).status).toBe(404);
    signedIn = false;
    expect((await call()).status).toBe(401);
    expect(tables).toEqual([]);
  });

  it("refuses when the database changes no row, as before", async () => {
    rows = [];
    expect((await call()).status).toBe(403);
  });
});
