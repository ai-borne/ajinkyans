// The app shell: the three tabs, the header's bell and avatar, the Add button and the sheet's close button.

// The count drawn on the bell.
const badge = (unread: number) => (unread > 99 ? "99+" : String(unread));

export const nav = {
  directory: "Directory",
  review: "Review",
  waiting: "Waiting",
  feed: "Feed",
  batch: "Batch",
  me: "Me",
  // The page the avatar opens. It has no tab.
  settings: "Settings",
  tabsLabel: "Main",
  // The bell's name says the count as it is drawn, so what is seen and what is heard are the same.
  bell: (unread: number) => (unread > 0 ? `Notifications, ${badge(unread)} unread` : "Notifications"),
  badge,
  // The avatar shows the member's initials, so its name has them too: somebody who steers by voice says what they see.
  avatar: (initials: string) => `Settings and profile, ${initials}`,
  // Shown in the avatar when a username has no letter to take.
  avatarFallback: "?",
  closeSheet: "Close",
} as const;
