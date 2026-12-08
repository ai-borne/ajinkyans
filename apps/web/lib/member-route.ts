import { hasArchiveAccess, readVouchingEnabled } from "@ajinkyans/core";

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
