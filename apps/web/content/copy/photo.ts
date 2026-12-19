import { reviewerWords } from "../reviewers.ts";

export const photo = {
  back: "Back to the archive",
  anonymous: "an alumnus",
  // The details sheet in the viewer and the details on the photograph's own page. Names only, never school numbers.
  details: "Details",
  detailLabels: {
    review: "Review",
    taken: "Taken",
    batch: "Batch",
    house: "House",
    occasion: "Occasion",
    tagged: "Tagged",
    uploadedBy: "Uploaded by",
  },
  occasionWithNote: (occasion: string, note: string) => `${occasion} — ${note}`,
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
