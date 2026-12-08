export function hasArchiveAccess(status: string | null | undefined, vouchingEnabled: boolean): boolean {
  if (status !== "pending" && status !== "vouched") return false;
  if (!vouchingEnabled) return true;
  return status === "vouched";
}

export function readVouchingEnabled(flag: boolean | null | undefined): boolean {
  return flag !== false;
}
