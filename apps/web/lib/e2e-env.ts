// What the browser tests give the local server they start. The server runs the real build with NO database, storage
// or email: every secret the app knows about is set to empty, even when the person's own shell has it, so a test can
// never reach live data. Only Turnstile is given values, and they are Cloudflare's published test keys: the site key
// always passes and the secret accepts anything, so they protect nothing and are safe to keep in the repository.
// https://developers.cloudflare.com/turnstile/troubleshooting/testing/
//
// The member screens need a sign-in and a database, so they get a second server that is pointed at the fake backend in
// e2e/fake-backend.ts. Its address may only be this computer's own, and its keys are made up.

export const TURNSTILE_TEST_KEYS = {
  siteKey: "1x00000000000000000000AA",
  secret: "1x0000000000000000000000000000000AA",
} as const;

export const E2E_HOSTS = "localhost,127.0.0.1";

// The four servers Playwright starts: the build with no database, the build on the fake backend, the fake backend, and the
// development server on the fake backend.
export const E2E_ADDRESSES = {
  signedOut: "http://localhost:4173",
  member: "http://localhost:4174",
  backend: "http://127.0.0.1:4175",
  devServer: "http://localhost:4176",
} as const;

// Words, not keys: they open nothing but the fake backend.
export const FAKE_KEYS = { anon: "made-up-anon-key", service: "made-up-service-key" } as const;
const FAKE_LINK_SECRET = "made-up-link-secret";

export const LOOPBACK = "127.0.0.1";

// The secret names come from the example file that lists them, so a secret added later is emptied here too.
export function secretNames(example: string): string[] {
  return example
    .split("\n")
    .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line.trim())?.[1])
    .filter((name): name is string => name !== undefined);
}

/** An address the fake backend may have: plain http on this computer itself, and nothing else. Throws for any other. */
export function localAddress(address: string): URL {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || url.protocol !== "http:" || url.hostname !== LOOPBACK || url.username || url.pathname !== "/") {
    throw new Error("The fake backend may use only this computer's own address: http://127.0.0.1 and a port.");
  }
  return url;
}

/** Throws if any of the app's secrets is set, naming them but never showing a value. */
export function assertNoSecrets(env: Record<string, string | undefined>, names: string[]): void {
  if (names.length === 0) throw new Error("The secret names are missing, so nothing can be checked.");
  const set = names.filter((name) => env[name]);
  if (set.length > 0) throw new Error(`The fake backend must not be given a secret, and these are set: ${set.join(", ")}`);
}

/** The person's own environment with every one of the app's secrets emptied. */
export function withoutSecrets(parent: Record<string, string | undefined>, names: string[]): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parent)) if (value !== undefined) env[key] = value;
  for (const name of names) env[name] = "";
  return env;
}

export function e2eServerEnv(parent: Record<string, string | undefined>, names: string[]): Record<string, string> {
  const env = withoutSecrets(parent, names);
  env.TURNSTILE_SITE_KEY = TURNSTILE_TEST_KEYS.siteKey;
  env.TURNSTILE_SECRET = TURNSTILE_TEST_KEYS.secret;
  env.TURNSTILE_HOSTNAMES = E2E_HOSTS;
  return env;
}

/** The same server for the member screens: every real secret still emptied, and the database is the fake backend. */
export function e2eMemberEnv(parent: Record<string, string | undefined>, names: string[], backend: string): Record<string, string> {
  return {
    ...e2eServerEnv(parent, names),
    SUPABASE_URL: localAddress(backend).origin,
    SUPABASE_ANON_KEY: FAKE_KEYS.anon,
    SUPABASE_SERVICE_ROLE_KEY: FAKE_KEYS.service,
    GLANCE_TOKEN_SECRET: FAKE_LINK_SECRET,
    PHOTO_LINK_SECRET: FAKE_LINK_SECRET,
  };
}
