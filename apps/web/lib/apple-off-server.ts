import { cookies } from "next/headers";
import { APPLE_CALLBACK_PATH, type AppleOffWorld, type Jar } from "./apple-off";
import { siteUrl, workerEnv } from "./env";
import { authedClient } from "./http";

/** The browser's cookies, as switching Apple's sign-in off uses them: out of any script's reach, and only for this site. */
export async function serverJar(request: Request): Promise<Jar> {
  const store = await cookies();
  const secure = new URL(request.url).protocol === "https:";
  return {
    get: (name) => store.get(name)?.value,
    set: (name, value, { path, seconds }) => void store.set(name, value, { path, maxAge: seconds, httpOnly: true, secure, sameSite: "lax" }),
    delete: (name, path) => void store.set(name, "", { path, maxAge: 0, httpOnly: true, secure, sameSite: "lax" }),
  };
}

/** The real pieces for lib/apple-off.ts. */
export async function appleOffWorld(request: Request): Promise<AppleOffWorld> {
  const env = workerEnv();
  return {
    session: () => authedClient(request),
    jar: await serverJar(request),
    secret: env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    appleSecret: env.APPLE_CLIENT_SECRET ?? "",
    returnTo: `${siteUrl(request, env)}${APPLE_CALLBACK_PATH}`,
    now: Date.now,
  };
}
