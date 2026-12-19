// The app shell: the four tabs, the header's bell and avatar, the Add button and the sheet's close button.
export const nav = {
  directory: "Directory",
  captains: "Captains",
  review: "Review",
  waiting: "Waiting",
  feed: "Feed",
  batch: "Batch",
  me: "Me",
  settings: "Settings",
  tabsLabel: "Main",
  bell: (unread: number) => (unread > 0 ? `Notifications, ${unread} unread` : "Notifications"),
  // The count drawn on the bell. The bell's name above always carries the exact number.
  badge: (unread: number) => (unread > 99 ? "99+" : String(unread)),
  avatar: "Settings and profile",
  // Shown in the avatar when a username has no letter to take.
  avatarFallback: "?",
  closeSheet: "Close",
} as const;
