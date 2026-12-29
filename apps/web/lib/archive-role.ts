import { hasArchiveAccess, readVouchingEnabled } from "@ajinkyans/core";
import type { SignedInClient } from "./http";

/** The role of a signed-in member who may open the archive (vouched, or vouching off). Null for anybody else. Asked with their own session. */
export async function archiveRole({ client, userId }: Pick<SignedInClient, "client" | "userId">): Promise<string | null> {
  const [{ data: profile }, flag] = await Promise.all([
    client.from("profiles").select("status, role").eq("id", userId).maybeSingle(),
    client.rpc("vouching_enabled"),
  ]);
  return profile && hasArchiveAccess(profile.status, readVouchingEnabled(flag.data)) ? profile.role : null;
}
