// Likes: the heart under every photograph, its count, what is said when a like is not saved, and the bell's notice to
// the uploader. The button's name stays "Like" either way; whether it is pressed says whether the member has liked.
export const likes = {
  actions: "Photograph actions",
  like: "Like",
  count: (count: number) => (count === 1 ? "1 like" : `${count} likes`),
  failed: "Your like was not saved. Please try again.",
  notice: (name: string) => `${name} liked your photograph`,
  // When the liker's name cannot be read.
  someone: "A member",
} as const;
