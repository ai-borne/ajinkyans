// Whether captains may release held photographs. Off unless the setting says yes in plain words, so a missing,
// empty or mistyped setting can never hand captains the power. The AI photo check does not read this setting.
const YES = new Set(["on", "true", "1", "yes"]);

export function captainReviewEnabled(value: unknown): boolean {
  return typeof value === "string" && YES.has(value.trim().toLowerCase());
}

// The one rule for who may release a held photograph: an admin always, a captain only while captain review is on.
// The review page, the menu and the allow route all ask this, so they cannot disagree.
export function canReleaseHeld(role: string | null | undefined, captainReviewOn: boolean): boolean {
  if (role === "admin") return true;
  return role === "captain" && captainReviewOn;
}
