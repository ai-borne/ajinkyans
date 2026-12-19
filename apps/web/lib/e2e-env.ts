// What the browser tests give the local server they start. The server runs the real build with NO database, storage
// or email: every secret the app knows about is set to empty, even when the person's own shell has it, so a test can
// never reach live data. Only Turnstile is given values, and they are Cloudflare's published test keys: the site key
// always passes and the secret accepts anything, so they protect nothing and are safe to keep in the repository.
// https://developers.cloudflare.com/turnstile/troubleshooting/testing/

export const TURNSTILE_TEST_KEYS = {
  siteKey: "1x00000000000000000000AA",
  secret: "1x0000000000000000000000000000000AA",
} as const;

export const E2E_HOSTS = "localhost,127.0.0.1";

// The secret names come from the example file that lists them, so a secret added later is emptied here too.
export function secretNames(example: string): string[] {
  return example
    .split("\n")
    .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line.trim())?.[1])
    .filter((name): name is string => name !== undefined);
}

export function e2eServerEnv(parent: Record<string, string | undefined>, names: string[]): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parent)) if (value !== undefined) env[key] = value;
  for (const name of names) env[name] = "";
  env.TURNSTILE_SITE_KEY = TURNSTILE_TEST_KEYS.siteKey;
  env.TURNSTILE_SECRET = TURNSTILE_TEST_KEYS.secret;
  env.TURNSTILE_HOSTNAMES = E2E_HOSTS;
  return env;
}
