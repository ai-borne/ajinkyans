// Who can release a held photograph, in words. It depends on the captain review setting, so every sentence that
// names the reviewers asks here and the words are written once.
export const reviewerWords = (captainReview: boolean): string => (captainReview ? "a captain or an admin" : "an admin");
