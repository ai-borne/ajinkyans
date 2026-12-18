export type BrowserConfig = { url: string; anonKey: string };

// The only Supabase values a page may hand to the browser: the project address and the public (anon) key. It copies
// those two fields by name, so a secret that is added to the environment later can never ride along by accident.
export function browserConfig(env: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string }): BrowserConfig | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  return { url: env.SUPABASE_URL, anonKey: env.SUPABASE_ANON_KEY };
}
