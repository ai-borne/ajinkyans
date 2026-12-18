import { hasArchiveAccess, readVouchingEnabled } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { canReleaseHeld } from "./captain-review";

type ProfileStatus = "pending" | "vouched";

export type MemberViewer = {
  userId: string | null;
  profile: { status: ProfileStatus } | null;
  vouchingEnabled?: boolean;
};

function vouchingOn(viewer: MemberViewer): boolean {
  return readVouchingEnabled(viewer.vouchingEnabled);
}

export function enterPath(viewer: MemberViewer): "/login" | "/onboarding" | "/waiting" | "/archive" {
  if (!viewer.userId) return "/login";
  if (!viewer.profile) return "/onboarding";
  if (!hasArchiveAccess(viewer.profile.status, vouchingOn(viewer))) return "/waiting";
  return "/archive";
}

export function waitingPath(viewer: MemberViewer): "/login" | "/onboarding" | "/archive" | null {
  if (!viewer.userId) return "/login";
  if (!viewer.profile) return "/onboarding";
  if (hasArchiveAccess(viewer.profile.status, vouchingOn(viewer))) return "/archive";
  return null;
}

export function onboardingPath(viewer: MemberViewer): "/login" | "/archive" | "/waiting" | null {
  if (!viewer.userId) return "/login";
  if (hasArchiveAccess(viewer.profile?.status, vouchingOn(viewer))) return "/archive";
  if (viewer.profile?.status === "pending") return "/waiting";
  return null;
}

export function adminPath(role: string): "/archive" | null {
  return role === "admin" ? null : "/archive";
}

// The review page is for whoever may release a held photograph: admins always, captains only while captain review is on.
export function reviewPath(role: string, captainReviewOn: boolean): "/archive" | null {
  return canReleaseHeld(role, captainReviewOn) ? null : "/archive";
}

/** A glance cookie never upgrades a visitor into the archive. */
export function archiveEntry(
  viewer: MemberViewer,
  glanceCookie: string | null,
): "/login" | "/onboarding" | "/waiting" | "/archive" {
  const path = enterPath(viewer);
  if (glanceCookie && path !== "/archive") return path;
  return path;
}

/** Member photo URLs require a signed-in member. The glance cookie is not that session. */
export function memberRouteAllows(input: { userId: string | null; glanceCookie: string | null }): boolean {
  if (input.glanceCookie && !input.userId) return false;
  return input.userId != null;
}

/** Public home. A profile continues at `/enter`, which applies `enterPath`. */
export function homePath(viewer: MemberViewer): "/" | "/enter" | "/onboarding" | "/waiting" | "/archive" | "/login" {
  if (!viewer.userId) return "/";
  if (viewer.profile) return "/enter";
  return enterPath(viewer);
}

/** Failed sign-in codes share one sentence. The code itself is not shown. */
export function loginErrorCopy(code: string | null | undefined): string | null {
  if (!code) return null;
  return copy.login.expired;
}
