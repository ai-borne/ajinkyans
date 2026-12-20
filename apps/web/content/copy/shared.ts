// A batch's family link (Phase 11): the page a family member opens, and the member's own list of links in Settings.
// A family member sees only who shared the link and the photographs; never another member's name or details. How long a
// link lasts is passed in (SHARE_LINK_HOURS in @ajinkyans/core), so these words never hold their own number.
export const shared = {
  // The family view.
  title: "Photographs",
  batchTitle: (year: number) => `Photographs of the ${year} batch`,
  sharedBy: (name: string, year: number) => `Shared by ${name}, Batch of ${year}`,
  sharedByName: (name: string) => `Shared by ${name}`,
  // Stands in for the sharer's name when it cannot be read.
  someone: "an alumnus",
  empty: "No photographs here yet.",
  failed: "Could not load these photographs.",
  ended: (hours: number) => `This link has ended. Family links work for ${hours} hours, or until the member who shared them revokes them.`,
  useLink: "Open the link you were sent.",
  joinAsk: "Are you an alumnus?",
  join: "Join",
  // Settings: the member's own family links.
  linksTitle: "Family links",
  linksLede: (hours: number) => `Each family link shows one batch's photographs to anyone who has it, for ${hours} hours. Revoking one ends it at once.`,
  linksEmpty: "You have no family links open.",
  loading: "Loading your family links…",
  loadFailed: "Could not load your family links",
  linkName: (year: number) => `Batch of ${year}`,
  // A link made before Phase 11 that is not for a batch, still working for its last hours.
  linkNameOther: "Older family link",
  ends: (when: string) => `Ends ${when}`,
  endsUnknown: (hours: number) => `Ends within ${hours} hours`,
  revoke: "Revoke",
  revokeNamed: (name: string) => `Revoke the family link for ${name}`,
  revoked: "Family link revoked. It no longer opens.",
  revokeFailed: "Could not revoke that link. Please try again.",
} as const;
