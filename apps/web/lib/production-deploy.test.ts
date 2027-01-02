import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { describe, it } from "node:test";
import config from "../cloudflare.config.ts";
import { checkoutProblems, parseDeployArgs, planSecrets, secretNamesOf, withSecretsFile } from "./production-deploy.ts";
import { SITE_HOST, SITE_ORIGIN } from "./site-origin.ts";

const names = secretNamesOf(config.worker.env as Record<string, { type: string }>);
const long = "k".repeat(40);
const DAY = 24 * 60 * 60;
const now = Date.UTC(2026, 11, 28);
/** Shaped as Apple's web secret is, and signed by nobody. */
function appleSecret(change: object = {}): string {
  const claims = { iss: "TEAM", sub: "com.ajinkyans.app.web", aud: "https://appleid.apple.com", exp: now / 1000 + 180 * DAY, ...change };
  return ["{}", JSON.stringify(claims), "made-up"].map((part) => Buffer.from(part).toString("base64url")).join(".");
}
const local: Record<string, string> = {
  ...Object.fromEntries(names.map((name) => [name, `${name}-${long}`])),
  SUPABASE_URL: "https://project.supabase.co",
  RESEND_FROM: `Ajinkyans <archive@${SITE_HOST}>`,
  SENTRY_DSN: "https://0123456789abcdef0123456789abcdef@o1.ingest.us.sentry.io/42",
  SITE_URL: "http://localhost:5173",
  TURNSTILE_HOSTNAMES: "localhost,127.0.0.1",
  SERVER_TIMING: "on",
  R2_SECRET_ACCESS_KEY: "never-sent",
  APPLE_SIGN_IN: "on",
  ERASE_STRAY_FILES: "on",
  APPLE_CLIENT_SECRET: appleSecret(),
};

const planned = (changes: Record<string, string | undefined> = {}) => planSecrets(names, { ...local, ...changes }, now);

describe("the secrets a production deploy sends", () => {
  it("are exactly the ones the Worker declares, so no R2 key can go with them", () => {
    const plan = planned();
    assert.ok(plan.ok);
    assert.deepEqual(Object.keys(plan.secrets).sort(), [...names].sort());
    assert.ok(names.length > 0 && names.every((name) => !name.startsWith("R2_")));
  });

  // The local file has the timing header on, for the tests and for measuring. Visitors have no use for it, so a deploy must not turn it on.
  it("take the live address, and the timing header being off, from the code and never from the local file", () => {
    const plan = planned();
    assert.ok(plan.ok);
    assert.equal(plan.secrets.SITE_URL, SITE_ORIGIN);
    assert.equal(plan.secrets.TURNSTILE_HOSTNAMES, SITE_HOST);
    assert.equal(plan.secrets.SERVER_TIMING, "off");
    assert.equal(plan.secrets.IP_HASH_SALT, local.IP_HASH_SALT);
  });

  it("stop the deploy when one is missing, naming it", () => {
    const plan = planned({ SUPABASE_ANON_KEY: " ", FOUNDER_EMAILS: undefined, PHOTO_LINK_SECRET: undefined });
    assert.ok(!plan.ok);
    assert.match(plan.problems.join("\n"), /SUPABASE_ANON_KEY/);
    assert.match(plan.problems.join("\n"), /FOUNDER_EMAILS/);
    assert.match(plan.problems.join("\n"), /PHOTO_LINK_SECRET/);
  });

  it("may leave email out, which the app treats as switched off, and say so", () => {
    const plan = planned({ RESEND_API_KEY: "", RESEND_FROM: undefined });
    assert.ok(plan.ok);
    assert.equal(plan.secrets.RESEND_API_KEY, "");
    assert.match(plan.notes.join("\n"), /RESEND_API_KEY/);
  });

  it("may leave error reports out, which is how to switch them off, and say so", () => {
    const plan = planned({ SENTRY_DSN: "" });
    assert.ok(plan.ok);
    assert.equal(plan.secrets.SENTRY_DSN, "");
    assert.equal(plan.notes[0], "Error reports stay off: SENTRY_DSN is empty.");
  });

  it("say that files without a photograph are only counted, until the switch is a plain on", () => {
    const said = (value?: string) => {
      const plan = planned({ ERASE_STRAY_FILES: value });
      return plan.ok ? plan.notes.filter((note) => note.includes("ERASE_STRAY_FILES")).length : plan.problems;
    };
    assert.deepEqual([undefined, "", "off", "on"].map(said), [1, 1, 1, 0]);
    assert.deepEqual(said("yes"), ['ERASE_STRAY_FILES is neither "on" nor "off".']);
  });

  it("say when Apple's secret stops working, and to renew it when that is near", () => {
    const plan = planned();
    assert.ok(plan.ok);
    assert.deepEqual(plan.notes, ["APPLE_CLIENT_SECRET works until 2027-06-26, 180 days from now."]);
    const late = planned({ APPLE_CLIENT_SECRET: appleSecret({ exp: now / 1000 + 20 * DAY }) });
    assert.ok(late.ok);
    assert.match(late.notes[0]!, /2027-01-17, 20 days from now\. Renew it now/);
  });

  it("may leave Apple out, which hides its button, and say so", () => {
    for (const change of [{ APPLE_SIGN_IN: "", APPLE_CLIENT_SECRET: "" }, { APPLE_SIGN_IN: "off", APPLE_CLIENT_SECRET: undefined }]) {
      const plan = planned(change);
      assert.ok(plan.ok);
      assert.deepEqual(plan.notes, ['Apple sign-in stays off: APPLE_SIGN_IN is not "on".']);
    }
  });

  it("stop the deploy when Apple's button would lead nowhere, without showing the secret", () => {
    for (const secret of ["", "not-a-secret", "a.b.c", appleSecret({ exp: now / 1000 - 1 }), appleSecret({ sub: "com.someone.else" })]) {
      const plan = planned({ APPLE_CLIENT_SECRET: secret });
      assert.ok(!plan.ok, secret);
      assert.match(plan.problems.join("\n"), /^APPLE_CLIENT_SECRET /);
      if (secret) assert.ok(!plan.problems.join("\n").includes(secret));
    }
    assert.ok(!planned({ APPLE_SIGN_IN: "yes" }).ok);
  });

  it("note a sender that is not on the site's own domain", () => {
    const plan = planned({ RESEND_FROM: "someone@other.example" });
    assert.ok(plan.ok);
    assert.match(plan.notes.join("\n"), /RESEND_FROM/);
    const own = planned();
    assert.ok(own.ok);
    assert.doesNotMatch(own.notes.join("\n"), /RESEND/);
  });

  it("says nothing about email to a program that sends none, such as the one that copies the photographs", () => {
    const plan = planSecrets(["SENTRY_DSN"], local, now);
    assert.ok(plan.ok);
    assert.deepEqual(plan.notes, []);
  });

  it("are refused when they would leave the live site open: test keys, a short secret, plain http", () => {
    for (const [name, value] of [
      ["TURNSTILE_SECRET", "1x0000000000000000000000000000000AA"],
      ["TURNSTILE_SITE_KEY", "3x00000000000000000000FF"],
      ["IP_HASH_SALT", "short"],
      ["GLANCE_TOKEN_SECRET", "short"],
      ["PHOTO_LINK_SECRET", "short"],
      ["SUPABASE_URL", "http://127.0.0.1:54321"],
      ["SENTRY_DSN", "https://key@elsewhere.example/42"],
    ] as const) {
      const plan = planned({ [name]: value });
      assert.ok(!plan.ok, name);
      assert.match(plan.problems.join("\n"), new RegExp(name));
    }
  });

  it("are never repeated in a message", () => {
    const plan = planned({ IP_HASH_SALT: "tiny-salt", SUPABASE_URL: "http://private.example", RESEND_FROM: "someone@other.example" });
    assert.ok(!plan.ok);
    assert.doesNotMatch(plan.problems.join("\n"), /tiny-salt|private\.example|other\.example/);
  });
});

describe("the file the secrets travel in", () => {
  it("is private to this user, holds plain JSON, and is gone afterwards", async () => {
    let seen = "";
    const result = await withSecretsFile({ A: "x$y" }, async (path) => {
      seen = path;
      assert.equal(statSync(path).mode & 0o777, 0o600);
      assert.equal(statSync(dirname(path)).mode & 0o777, 0o700);
      assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { A: "x$y" });
      return 7;
    });
    assert.equal(result, 7);
    assert.ok(!existsSync(dirname(seen)));
  });

  it("is gone when the deploy fails, too", async () => {
    let seen = "";
    await assert.rejects(
      withSecretsFile({ A: "1" }, async (path) => {
        seen = path;
        throw new Error("failed");
      }),
      /failed/,
    );
    assert.ok(!existsSync(dirname(seen)));
  });
});

describe("the command and the checkout", () => {
  it("only checks unless --deploy is given, and takes nothing else", () => {
    assert.deepEqual(parseDeployArgs([]), { ok: true, deploy: false });
    assert.deepEqual(parseDeployArgs(["--", "--deploy"]), { ok: true, deploy: true });
    assert.equal(parseDeployArgs(["--force"]).ok, false);
    assert.equal(parseDeployArgs(["--deploy", "--deploy"]).ok, false);
  });

  it("deploys only what is on main: no other commit, and no unsaved change", () => {
    assert.deepEqual(checkoutProblems({ status: "", head: "abc", main: "abc" }), []);
    assert.equal(checkoutProblems({ status: " M worker.ts", head: "abc", main: "abc" }).length, 1);
    assert.equal(checkoutProblems({ status: "", head: "abc", main: "def" }).length, 1);
  });
});
