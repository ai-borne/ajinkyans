export const notices = {
  title: "Notices",
  loading: "Loading notices…",
  empty: "No notices yet.",
  tagged: (schoolNumber: string) => `School No. ${schoolNumber} was tagged in a photograph.`,
  open: "Open photograph",
  // For admins only. Neither report notice names the reporter; both open Review.
  reported: "A photograph has been reported.",
  reportHeld: (count: number) => `A photograph is held after reports from ${count} members.`,
  openReview: "Open Review",
  markRead: "Mark read",
} as const;
