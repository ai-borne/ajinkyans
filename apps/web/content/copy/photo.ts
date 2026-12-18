import { reviewerWords } from "../reviewers.ts";

export const photo = {
  back: "Back to the archive",
  missingYear: "undated",
  uploadedBy: (name: string, schoolNumber: string) => `Uploaded by ${name}, School No. ${schoolNumber}`,
  anonymous: "an alumnus",
  capture: (year: string) => `Capture year: ${year}`,
  batch: (year: string) => `Batch: ${year}`,
  house: (house: string) => `House: ${house}`,
  occasion: (occasion: string, note: string | null) => `Occasion: ${occasion}${note ? ` — ${note}` : ""}`,
  tags: (list: string) => `Tagged school numbers: ${list}`,
  noTags: "none",
  waiting: (captainReview: boolean) =>
    `Only the uploader, the captains and the admins can see this photograph until ${reviewerWords(captainReview)} approves it.`,
  remove: "Remove photograph",
  removed: "Photograph removed",
  removeFailed: "Could not remove the photograph",
  tagLabel: "Tag school numbers",
  tagPlaceholder: "1204, 1188",
  tag: "Tag",
  tagSaved: "Tags saved",
  tagFailed: "Could not tag",
  unavailable: "Photograph unavailable",
  original: "Original",
  originalLabel: "Original photograph, opens in a new tab",
} as const;
