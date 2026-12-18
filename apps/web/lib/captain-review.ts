// The setting itself lives in the database, as one row of app_flags, and is read through fetchCaptainReview in core.
// The AI photo check does not read it.
// The one rule for who may release a held photograph: an admin always, a captain only while captain review is on.
// The review page, the menu and the allow route all ask this, so they cannot disagree.
export function canReleaseHeld(role: string | null | undefined, captainReviewOn: boolean): boolean {
  if (role === "admin") return true;
  return role === "captain" && captainReviewOn;
}
