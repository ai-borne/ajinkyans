import { hasArchiveAccess, isAdmin, readVouchingEnabled } from "@ajinkyans/core";
import { copy } from "@/content/copy";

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

// The review page is for admins, the only members who release held photographs. Everyone else goes to the Feed.
export function reviewPath(role: string): "/archive" | null {
  return isAdmin(role) ? null : "/archive";
}

/** Public home. A signed-in visitor goes straight to their own page, with no stop at `/enter` on the way. */
export function homePath(viewer: MemberViewer): "/" | "/onboarding" | "/waiting" | "/archive" | "/login" {
  if (!viewer.userId) return "/";
  return enterPath(viewer);
}

/** One sentence for a robot check that ran out, and one for everything else. The code itself is not shown. */
export function loginErrorCopy(code: string | null | undefined): string | null {
  if (!code) return null;
  return code === "turnstile" ? copy.login.expired : copy.login.failed;
}
