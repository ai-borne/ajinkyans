import { reviewerWords } from "../reviewers.ts";

export const review = {
  title: "Held photographs",
  lede: (captainReview: boolean) => `A photograph stays held until ${reviewerWords(captainReview)} allows it.`,
  loading: "Loading held photographs…",
  empty: "No photographs are held.",
  failed: "Could not load held photographs",
  held: "Held",
  allow: "Allow",
  allowed: "Photograph allowed",
  allowFailed: "Could not allow the photograph",
} as const;
