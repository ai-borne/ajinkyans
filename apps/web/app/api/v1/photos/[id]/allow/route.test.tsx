import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { POST } from "./route";

// The real route and the real release logic, with only the sign-in and the database client made up. The setting comes from
// the database function, as it does for the app and for the database guard.
// This pins that the server itself refuses a captain while captain review is off, not just the screen.
let captainReview = false;
let role: string | null = "admin";
let rows: { id: string }[] = [{ id: "ok" }];
let updates: unknown[] = [];
let tables: string[] = [];
let signedIn = true;

vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  authedClient: async () => {
    if (!signedIn) return { error: Response.json({ error: "sign in" }, { status: 401 }) };
    const client = {
      rpc: async () => ({ data: captainReview, error: null }),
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
  captainReview = false;
  role = "admin";
  rows = [{ id }];
  updates = [];
  tables = [];
  signedIn = true;
});
afterEach(() => vi.clearAllMocks());

describe("allow route with captain review off (the default)", () => {
  it("lets an admin release a held photograph", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(updates).toEqual([{ moderation_status: "clear" }]);
  });

  it("refuses a captain on the server, with the usual sentence, and never touches the photograph", async () => {
    role = "captain";
    const response = await call();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: apiErrors.cannotAllow });
    expect(updates).toEqual([]);
    expect(tables).not.toContain("photos");
  });

  it("refuses an alumnus and a member whose role cannot be read", async () => {
    for (const refused of ["alumnus", null]) {
      role = refused;
      expect((await call()).status).toBe(403);
    }
    expect(updates).toEqual([]);
  });
});

describe("allow route with captain review on", () => {
  beforeEach(() => {
    captainReview = true;
  });

  it("lets an admin and a captain release a held photograph", async () => {
    for (const allowed of ["admin", "captain"]) {
      role = allowed;
      expect((await call()).status).toBe(200);
    }
    expect(updates).toHaveLength(2);
  });

  it("still refuses an alumnus", async () => {
    role = "alumnus";
    expect((await call()).status).toBe(403);
    expect(updates).toEqual([]);
  });
});

describe("allow route in either state", () => {
  it("answers 404 for an id that is not an id, and 401 when nobody is signed in, before looking at any role", async () => {
    for (const on of [false, true]) {
      captainReview = on;
      expect((await call("not-an-id")).status).toBe(404);
      signedIn = false;
      expect((await call()).status).toBe(401);
      signedIn = true;
    }
    expect(tables).toEqual([]);
  });

  it("refuses when the database changes no row, as before", async () => {
    rows = [];
    expect((await call()).status).toBe(403);
  });
});
