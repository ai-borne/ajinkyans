// Blocking a member, offered after a report, and the list in Settings to undo it. Blocks are private: the member
// blocked is never told, and these words never say who has blocked whom except to the member who did it.
export const block = {
  offer: (name: string) => `Also block ${name}?`,
  explain: "You will no longer see their photographs or their notices. They are not told.",
  ask: (name: string) => `Block ${name}`,
  confirm: "Block",
  cancel: "Not now",
  blocking: "Blocking…",
  blocked: (name: string) => `${name} is blocked. Their photographs are gone from your Feed.`,
  failed: "The block was not saved. Please try again.",
  // Stands in for the member's name, mid-sentence, when it cannot be read.
  someone: "this member",
  listTitle: "Blocked members",
  listLede: "They are not told. Unblocking shows their photographs to you again.",
  loading: "Loading blocked members…",
  loadFailed: "Could not load blocked members",
  empty: "You have not blocked anyone.",
  // A blocked member's name when it cannot be read, at the start of a line.
  unnamed: "A member",
  unblock: "Unblock",
  unblockNamed: (name: string) => `Unblock ${name}`,
  unblocked: (name: string) => `${name} is unblocked.`,
  unblockFailed: "Could not unblock. Please try again.",
} as const;
