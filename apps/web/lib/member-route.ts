type ProfileStatus = "pending" | "vouched";

export type MemberViewer = {
  userId: string | null;
  profile: { status: ProfileStatus } | null;
};

export function enterPath(viewer: MemberViewer): "/login" | "/onboarding" | "/waiting" | "/archive" {
  if (!viewer.userId) return "/login";
  if (!viewer.profile) return "/onboarding";
  if (viewer.profile.status !== "vouched") return "/waiting";
  return "/archive";
}

export function waitingPath(viewer: MemberViewer): "/login" | "/onboarding" | "/archive" | null {
  if (!viewer.userId) return "/login";
  if (!viewer.profile) return "/onboarding";
  if (viewer.profile.status === "vouched") return "/archive";
  return null;
}

export function onboardingPath(viewer: MemberViewer): "/login" | "/archive" | "/waiting" | null {
  if (!viewer.userId) return "/login";
  if (viewer.profile?.status === "vouched") return "/archive";
  if (viewer.profile?.status === "pending") return "/waiting";
  return null;
}

export function adminPath(role: string): "/archive" | null {
  return role === "admin" ? null : "/archive";
}
