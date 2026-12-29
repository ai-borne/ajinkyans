export const photo = {
  loading: "Loading the photograph…",
  back: "Back to the archive",
  anonymous: "an alumnus",
  // Who posted a photograph, its batch and its occasion, in one line under it.
  byline: (parts: readonly string[]) => parts.join(" · "),
  // The details sheet in the viewer and the details on the photograph's own page.
  details: "Details",
  // The viewer's ⋯ menu.
  more: "More options",
  detailLabels: {
    review: "Review",
    taken: "Taken",
    batch: "Batch",
    house: "House",
    occasion: "Occasion",
    uploadedBy: "Uploaded by",
  },
  occasionWithNote: (occasion: string, note: string) => `${occasion} — ${note}`,
  waiting: "Only you and the admins can see this photograph until an admin approves it.",
  remove: "Remove photograph",
  removed: "Photograph removed",
  removeFailed: "Could not remove the photograph",
  // Above the tag box: names, and the number itself where no member has it yet. Nobody, when every tag has its own remove button.
  tagged: (who: readonly string[]) => `Tagged: ${who.join(", ")}`.trimEnd(),
  taggedNone: "Nobody is tagged yet.",
  tagLabel: "Tag school numbers",
  tagPlaceholder: "1204, 1188",
  tag: "Tag",
  // What adding numbers did, in one line: which were saved, and which were not, never why.
  tagResult: (saved: readonly string[], skipped: readonly string[]) =>
    [saved.length > 0 && `Tagged ${saved.join(", ")}`, skipped.length > 0 && `Not added: ${skipped.join(", ")}`].filter(Boolean).join(". "),
  tagFailed: "Could not tag",
  removeTag: (name: string) => `Remove the tag ${name}`,
  removeTagAsk: (name: string) => `Remove the tag ${name} from this photograph?`,
  removeOwnTagAsk: "Take your tag off this photograph? Nobody else can put it back.",
  tagRemoved: "Tag removed",
  tagRemoveFailed: "Could not remove the tag",
  unavailable: "Photograph unavailable",
} as const;
