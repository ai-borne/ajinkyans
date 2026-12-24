const photographs = (count: number) => (count === 1 ? "1 photograph" : `${count} photographs`);

// A post: one upload, however many photographs it holds. Its words are said once, whichever photograph is on the screen.
export const post = {
  photographs,
  // Which photograph of the post is on the screen, over its corner and in its name for a screen reader.
  place: (position: number, count: number) => `${position} of ${count}`,
  // A photograph or a tile, and what more there is to know about it.
  named: (parts: readonly string[]) => parts.join(". "),
  with: (names: readonly string[], others: number) => {
    if (others > 0) return `With ${names.join(", ")} and ${others} others`;
    return names.length < 2 ? `With ${names.join("")}` : `With ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  },
  remove: "Remove post",
  removeAsk: (count: number) => (count === 1 ? "Remove this post and its photograph?" : `Remove this post and its ${photographs(count)}?`),
  removed: "Post removed",
  removeFailed: "Could not remove the post",
} as const;
