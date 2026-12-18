export const notices = {
  title: "Notices",
  loading: "Loading notices…",
  empty: "No notices yet.",
  tagged: (schoolNumber: string) => `School No. ${schoolNumber} was tagged in a photograph.`,
  open: "Open photograph",
  markRead: "Mark read",
} as const;
