import { createBrowserClient } from "@supabase/ssr";
import type { CoreClient } from "@ajinkyans/core/client";
import type { Database } from "@ajinkyans/core";
import { sessionCookieOptions } from "./session-cookie";

// The one Supabase client for the browser, made once per project and key. The member pages' providers use it, and the
// sign-in button loads this file only when it is pressed, so a page nobody has signed in on never downloads it. The member pages hand in
// their own way of asking (lib/noticing-session-end.ts); signing in has no session yet that could end.
const browsers = new Map<string, CoreClient>();

export function browserClient(url: string, anonKey: string, ask?: typeof fetch): CoreClient {
  const key = `${url}\n${anonKey}`;
  const existing = browsers.get(key);
  if (existing) return existing;
  const created = createBrowserClient<Database>(url, anonKey, {
    cookieOptions: sessionCookieOptions(globalThis.location?.origin),
    ...(ask && { global: { fetch: ask } }),
  });
  browsers.set(key, created);
  return created;
}
