const likeCount = (count: number) => (count === 1 ? "1 like" : `${count} likes`);

// Likes: the heart under every photograph, its count, what is said when a like is not saved, and the bell's notice to
// the uploader. The button's name stays "Like" either way; whether it is pressed says whether the member has liked.
export const likes = {
  actions: "Photograph actions",
  like: "Like",
  count: likeCount,
  // The button that shows only the heart and the number says both words and number to a screen reader.
  likeWithCount: (count: number) => `Like, ${likeCount(count)}`,
  failed: "Your like was not saved. Please try again.",
  notice: (name: string) => `${name} liked your photograph`,
  // When the name of who liked or tagged cannot be read.
  someone: "A member",
} as const;
