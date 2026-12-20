import { cookies } from "next/headers";
import { SHARE_COOKIE } from "./family-cookie";

// The batch family link's cookie as a server page reads it: the link's hash, or nothing.
export async function readShareCookie(): Promise<string | null> {
  return (await cookies()).get(SHARE_COOKIE)?.value ?? null;
}
