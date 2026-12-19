export function hasArchiveAccess(status: string | null | undefined, vouchingEnabled: boolean): boolean {
  if (status !== "pending" && status !== "vouched") return false;
  if (!vouchingEnabled) return true;
  return status === "vouched";
}

export function readVouchingEnabled(flag: boolean | null | undefined): boolean {
  return flag !== false;
}

// The one place the app reads a member's role. Only admins review, release and remove photographs; every other value,
// including one the database type still lists but no profile may hold, means an ordinary member.
export function isAdmin(role: string | null | undefined): boolean {
  return role === "admin";
}
