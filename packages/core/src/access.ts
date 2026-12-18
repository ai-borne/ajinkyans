export function hasArchiveAccess(status: string | null | undefined, vouchingEnabled: boolean): boolean {
  if (status !== "pending" && status !== "vouched") return false;
  if (!vouchingEnabled) return true;
  return status === "vouched";
}

export function readVouchingEnabled(flag: boolean | null | undefined): boolean {
  return flag !== false;
}

// Whether captains may release held photographs, as the database reports it. Unlike vouching, the safe answer is off:
// only a real true switches it on, so a missing, odd or failed answer leaves release to admins.
export function readCaptainReview(flag: boolean | null | undefined): boolean {
  return flag === true;
}
