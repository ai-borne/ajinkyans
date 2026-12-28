import {
  DIAGNOSTIC_ALERTS,
  DIAGNOSTIC_LIMITS,
  WITHHELD,
  cleanDiagnosticEvent,
  isOurs,
  safeCode,
  safeFile,
  safeMessage,
  safeRoute,
  type DiagnosticEvent,
} from "./diagnostics";
import { diagnosticEventSchema } from "./diagnostic-schema";

// Everything a member could be known by, as it could turn up in an error's words, a file's address or a function's name.
const PERSONAL = {
  name: "Rahul Patil",
  email: "rahul.patil@example.com",
  schoolNumber: "4821",
  fileName: "IMG_2031 Rahul at Satara.jpg",
  token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI0ODIxIn0.c2lnbmF0dXJl",
  cookie: "sb-access-token=abc123def456",
  query: "?code=9f8e7d&next=/me",
  photo: "blob:https://ajinkyans.com/0b1c2d3e-aaaa-bbbb-cccc-1234567890ab",
} as const;
const values = Object.entries(PERSONAL);

const event = (changes: Partial<DiagnosticEvent> = {}): DiagnosticEvent => ({
  event_id: "a".repeat(32),
  timestamp: 1_790_000_000,
  platform: "javascript",
  level: "error",
  release: "58df1bf",
  tags: { area: "screen", side: "browser" },
  exception: { values: [{ type: "TypeError", value: "Load failed" }] },
  ...changes,
});

describe("the words of an error", () => {
  it.each([
    ["TypeError", "Cannot read properties of undefined (reading 'map')"],
    ["TypeError", "Cannot set properties of null (setting 'scrollTop')"],
    ["TypeError", "undefined is not an object (evaluating 'e.posts.length')"],
    ["TypeError", "a.map is not a function"],
    ["ReferenceError", "Can't find variable: caches"],
    ["RangeError", "Maximum call stack size exceeded"],
    ["TypeError", "Failed to fetch"],
    ["TypeError", "Load failed"],
  ])("are kept when a browser wrote them itself: %s: %s", (type, message) => {
    expect(safeMessage(type, message)).toBe(message);
  });

  it("keep the number of a React error and nothing after it, since what follows can quote the screen", () => {
    const message = `Minified React error #418; visit https://react.dev/errors/418?args[]=${PERSONAL.name} for the full message`;
    expect(safeMessage("Error", message)).toBe("Minified React error #418");
  });

  it("keep only the start of a sentence that goes on to quote what it was given", () => {
    expect(safeMessage("SyntaxError", `Unexpected token 'R', "${PERSONAL.name}" is not valid JSON`)).toBe("Unexpected token");
    expect(safeMessage("TypeError", `Failed to fetch dynamically imported module: https://ajinkyans.com/x.js${PERSONAL.query}`)).toBe("Failed to fetch dynamically imported module");
    expect(safeMessage("TypeError", `Cannot use 'in' operator to search for 'length' in ${PERSONAL.name}`)).toBe("Cannot use 'in' operator");
  });

  it.each(values)("never carry a member's %s, wherever it stands", (_, personal) => {
    for (const type of ["Error", "TypeError", "SyntaxError", "PostgrestError"]) {
      for (const message of [personal, `Could not save ${personal}`, `Load failed ${personal}`, `${personal} is not a function`, `Cannot read properties of undefined (reading '${personal}')`]) {
        expect(safeMessage(type, message)).not.toContain(personal);
      }
    }
  });

  it("are withheld when somebody else wrote them, and say so", () => {
    expect(safeMessage("Error", "Anything at all")).toBe(WITHHELD);
    expect(safeMessage("PostgrestError", "Failed to fetch")).toBe(WITHHELD);
    expect(safeMessage("TypeError", undefined)).toBe(WITHHELD);
  });
});

describe("where it happened", () => {
  it("keeps the name of our own script, wherever the page was, and nothing else of the address", () => {
    expect(safeFile(`https://ajinkyans.com/_next/static/chunks/v2-DlAuqG2W.js${PERSONAL.query}`)).toBe("app:///_next/static/chunks/v2-DlAuqG2W.js");
  });

  it("does not take a page, a family link or a browser extension for one of our scripts", () => {
    for (const file of ["https://ajinkyans.com/s/Abc123token", "https://ajinkyans.com/photo/1?x=2", "chrome-extension://abc/content.js", "<anonymous>", PERSONAL.photo, undefined]) {
      expect(isOurs(safeFile(file))).toBe(false);
      expect(safeFile(file)).toBe("other");
    }
  });

  it("keeps the name of the server's script, and not the folders of the computer it ran on", () => {
    for (const file of ["index.js", "file:///index.js", "/index.js"]) expect(safeFile(file)).toBe("app:///worker/index.js");
    expect(safeFile("file:///Users/rahul/site/.cloudflare/output/bundle/_next/static/route-CncauDQb.js")).toBe("app:///worker/_next/static/route-CncauDQb.js");
    // A script that several pages share is named after all of them.
    const shared = "app:///worker/_next/static/framework~index~app-rsc-response-stage~app-route-handler-dispatch~app-page-cache~app-page-c~ewuzrsvl-CcOTYhCj.js";
    expect(safeFile(shared)).toBe(shared);
  });

  it("names a route without the ids and tokens in it", () => {
    expect(safeRoute("/api/v1/photos/0b1c2d3e-aaaa-bbbb-cccc-1234567890ab/tags")).toBe("/api/v1/photos/*/tags");
    expect(safeRoute("/api/v1/photos/[id]/tags")).toBe("/api/v1/photos/*/tags");
    expect(safeRoute("/s/averylongfamilytoken")).toBe("/s/*");
    expect(safeRoute("/batch/1985?who=rahul")).toBe("/batch/*");
    expect(safeRoute("/")).toBe("/");
  });

  it("keeps a code the database or the sign-in service gave, and no other text", () => {
    for (const code of ["42501", "23505", "AJ001", "PGRST116", "flow_state_expired"]) expect(safeCode(code)).toBe(code);
    for (const code of [PERSONAL.email, PERSONAL.name, "", undefined, 42501]) expect(safeCode(code)).toBeUndefined();
  });
});

describe("a whole report", () => {
  const stuffed = () =>
    ({
      ...event(),
      user: { id: "0b1c2d3e", email: PERSONAL.email, username: PERSONAL.name, ip_address: "203.0.113.7" },
      request: { url: `https://ajinkyans.com/me${PERSONAL.query}`, cookies: PERSONAL.cookie, headers: { Cookie: PERSONAL.cookie }, data: PERSONAL.schoolNumber },
      extra: { fileName: PERSONAL.fileName, photo: PERSONAL.photo },
      contexts: { state: { name: PERSONAL.name } },
      transaction: `/s/${PERSONAL.token}`,
      server_name: PERSONAL.name,
      tags: { area: "upload", side: "browser", step: "answer", status: 503, code: PERSONAL.email, route: `/photo/${PERSONAL.schoolNumber}`, member: PERSONAL.name },
      exception: {
        values: [
          {
            type: PERSONAL.name,
            value: `Could not add ${PERSONAL.fileName} for ${PERSONAL.email} (${PERSONAL.schoolNumber}) ${PERSONAL.token}`,
            stacktrace: { frames: [{ filename: PERSONAL.photo, function: PERSONAL.email, lineno: 3, colno: 9, vars: { who: PERSONAL.name }, context_line: PERSONAL.name }] },
          },
        ],
      },
      breadcrumbs: [{ category: "uploadStarted", timestamp: 1_790_000_000, message: PERSONAL.fileName, data: { url: PERSONAL.query } }],
    }) as unknown;

  it.each(values)("holds no trace of a member's %s once the Worker has checked it", (_, personal) => {
    const checked = diagnosticEventSchema.safeParse(stuffed());
    expect(checked.success).toBe(true);
    expect(JSON.stringify(cleanDiagnosticEvent(checked.data!))).not.toContain(personal);
  });

  it("holds only the fields on the list, so a new one has to be put there on purpose", () => {
    const clean = cleanDiagnosticEvent(diagnosticEventSchema.parse(stuffed()));
    expect(Object.keys(clean).sort()).toEqual(["breadcrumbs", "environment", "event_id", "exception", "fingerprint", "level", "platform", "release", "tags", "timestamp"]);
    expect(clean.tags).toEqual({ area: "upload", side: "browser", step: "answer", status: 503, route: "/photo/*" });
    expect(clean.breadcrumbs).toEqual([{ category: "uploadStarted", timestamp: 1_790_000_000 }]);
  });

  it("is told apart by what went wrong, so one fault is one issue and not one for each member", () => {
    const failed = (code: string) => cleanDiagnosticEvent(event({ tags: { area: "tags", side: "server", code } })).fingerprint;
    expect(failed("42501")).toEqual(failed("42501"));
    expect(failed("42501")).not.toEqual(failed("23503"));
    // Sentry sorts a screen's own errors by where in the code they happened.
    expect(cleanDiagnosticEvent(event()).fingerprint).toBeUndefined();
  });

  it("is written about again the next day when it is an alert, which carries a number and is the server's alone to send", () => {
    const alert = (timestamp: number, count: number) => cleanDiagnosticEvent(event({ timestamp, tags: { area: "newAdmin", side: "server", count } }));
    expect(alert(1_790_000_000, 1).tags).toEqual({ area: "newAdmin", side: "server", count: 1 });
    expect(alert(1_790_000_000, 1).fingerprint).toEqual(alert(1_790_000_060, 2).fingerprint);
    expect(alert(1_790_000_000, 1).fingerprint).not.toEqual(alert(1_790_086_400, 1).fingerprint);
    for (const area of Object.keys(DIAGNOSTIC_ALERTS)) {
      expect(diagnosticEventSchema.safeParse({ ...event(), tags: { area, side: "browser" } }).success, area).toBe(false);
    }
  });

  it("is refused when it is not one: wrong kind, unknown area, or far too much of anything", () => {
    const frame = { filename: "x", lineno: 1 };
    for (const wrong of [
      null,
      [],
      {},
      { ...event(), event_id: "short" },
      { ...event(), type: "transaction" },
      { ...event(), tags: { area: "gossip", side: "browser" } },
      { ...event(), tags: { area: "screen", side: "browser", status: 9999 } },
      { ...event(), exception: { values: [] } },
      { ...event(), exception: { values: Array(DIAGNOSTIC_LIMITS.errors + 1).fill({ type: "Error" }) } },
      { ...event(), exception: { values: [{ type: "Error", stacktrace: { frames: Array(DIAGNOSTIC_LIMITS.frames + 1).fill(frame) } }] } },
      { ...event(), breadcrumbs: Array(DIAGNOSTIC_LIMITS.crumbs + 1).fill({ category: "uploadStarted", timestamp: 1 }) },
      { ...event(), release: `${PERSONAL.name}` },
    ]) expect(diagnosticEventSchema.safeParse(wrong).success, JSON.stringify(wrong)?.slice(0, 80)).toBe(false);
  });
});
