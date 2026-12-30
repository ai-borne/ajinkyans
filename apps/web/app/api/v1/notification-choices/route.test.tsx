// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { reportServerError } from "@/lib/diagnostics-server";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { GET, PUT } from "./route";

// The real route. The member's own session asks the database, which knows whose choice it is: the request never says.
let signedIn: boolean;
let reply: (query: FakeQuery) => FakeReply;
let session: ReturnType<typeof fakeService>;
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  authedClient: async () => (signedIn ? { client: session.client, userId: "u1", email: null } : { error: Response.json({}, { status: 401 }) }),
}));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));

const address = "https://ajinkyans.test/api/v1/notification-choices";
const read = async () => answered(await GET(new Request(address)));
const save = async (body: unknown, headers?: Record<string, string>) =>
  answered(await PUT(new Request(address, { method: "PUT", headers, body: typeof body === "string" ? body : JSON.stringify(body) })));
const answered = async (response: Response) => ({ status: response.status, body: await response.json() });

beforeEach(() => {
  signedIn = true;
  reply = (query) => (query.rpc === "my_notification_choices" ? { data: [{ tag_email: true }] } : { data: null });
  session = fakeService((query) => reply(query));
  vi.mocked(reportServerError).mockClear();
});

describe("a member's choice about tag emails", () => {
  it("is read, and saved, with their own session", async () => {
    expect(await read()).toEqual({ status: 200, body: { tagEmail: true } });
    expect(await save({ tagEmail: false })).toEqual({ status: 200, body: { tagEmail: false } });
    expect(session.queries.map(({ rpc, args }) => [rpc, args])).toEqual([["my_notification_choices", undefined], ["choose_notifications", { p_tag_email: false }]]);
  });

  it("is nobody's when nobody is signed in", async () => {
    signedIn = false;
    expect([(await read()).status, (await save({ tagEmail: false })).status]).toEqual([401, 401]);
    expect(session.queries).toEqual([]);
  });

  it("is refused when it is no choice, or says whose it is", async () => {
    for (const body of ["not json", null, {}, { tagEmail: "false" }, { tagEmail: null }, { tagEmail: false, memberId: "somebody-else" }, "x".repeat(5_000)]) {
      expect(await save(body)).toEqual({ status: 400, body: { error: apiErrors.choiceNotSaved } });
    }
    expect(await save({ tagEmail: false }, { "content-length": "9000000" })).toEqual({ status: 400, body: { error: apiErrors.choiceNotSaved } });
    expect(session.queries).toEqual([]);
  });

  it("is never guessed when the database cannot answer: that is said, and reported by its code alone", async () => {
    reply = () => ({ data: null, error: { code: "42883", message: "function my_notification_choices for u1" } });
    expect(await read()).toEqual({ status: 503, body: { error: apiErrors.choiceNotRead } });
    expect(await save({ tagEmail: true })).toEqual({ status: 503, body: { error: apiErrors.choiceNotSaved } });
    expect(vi.mocked(reportServerError).mock.calls).toEqual([[{ area: "server", step: "ask", code: "42883" }], [{ area: "server", step: "save", code: "42883" }]]);
  });
});
