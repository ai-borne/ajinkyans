const addedCount = (done: number, total: number) =>
  `${done} of ${total} ${total === 1 ? "photograph" : "photographs"} added`;

export const upload = {
  title: "Add photographs from this phone",
  lede: "The original file stays on your device. Only smaller copies, without location or camera details, are sent and stored privately.",
  pick: "Choose photographs",
  shared: "These details apply to every chosen photograph.",
  details: "Add a house or occasion",
  people: "Tag people, if you remember their numbers",
  drop: "Drop photographs here, or choose files",
  date: "The capture date is read from each photograph.",
  batch: "Batch (pass-out year)",
  house: "House",
  occasion: "Occasion",
  note: "Caption",
  notePlaceholder: "Shown with the photograph",
  tags: "Tag school numbers",
  tagPlaceholder: "1204, 1188",
  choose: "Choose a photograph",
  tooLarge: (megabytes: number) => `Photographs must be ${megabytes} MB or smaller`,
  shrinkFailed: "This photograph could not be made small enough to add",
  unreadable: "This device could not read that photograph",
  failed: "Upload failed",
  added: "Photograph added",
  addedMany: (count: number) => `${count} photographs added`,
  addedArchive: "Photograph added. It is in the archive.",
  addedManyArchive: (count: number) => `${count} photographs added. They are in the archive.`,
  addedHeld: "Photograph added. You can see it now. Your batch can see it once an admin approves it.",
  addedManyHeld: (count: number) =>
    `${count} photographs added. You can see them now. Your batch can see them once an admin approves them.`,
  heic: "This phone or computer cannot open HEIC, the kind of photograph an iPhone takes. Save it as a JPEG and choose that, or add it from the iPhone.",
  // Only when the part of the app that reads dates did not arrive, though asked for again. A photograph that has no date is simply added.
  dateNotRead: "The date of this photograph could not be read, so it was not added. Choose Retry. If that does not help, close the app, open it and choose the photograph again.",
  // One kept since an earlier visit, when the phone itself has cleared it away.
  copyGone: "This photograph is no longer on this phone. Choose it again to add it.",
  rowFailed: "That photograph was not added",
  retry: (count: number) => (count === 1 ? "Retry 1 photograph" : `Retry ${count} photographs`),
  notAdded: (count: number) => (count === 1 ? "1 photograph was not added." : `${count} photographs were not added.`),
  keptAdded: (count: number) =>
    count === 1
      ? "1 photograph is already added and will not be sent again."
      : `${count} photographs are already added and will not be sent again.`,
  retryHint: "Choose Retry to send only the ones that were not added.",
  progress: addedCount,
  progressName: "Upload progress",
  progressValue: (percent: number, done: number, total: number) => `${percent} percent. ${addedCount(done, total)}`,
  removePhoto: (position: number) => `Remove photo ${position}`,
  zoneLabel: "Photographs to add",
  dropActive: "Let go to add these photographs",
  skipped: (count: number) =>
    count === 1
      ? "1 file was left out because it is not a photograph."
      : `${count} files were left out because they are not photographs.`,
  tooMany: (limit: number) => `One post holds ${limit} photographs. Add the others in another post.`,
  finishedTitle: "All done",
  viewArchive: "Open the archive",
  viewPhoto: "Open the photograph",
  busy: "Uploading…",
  // Every byte has left the phone, and the server is looking at the photograph.
  checking: "Checking photograph…",
  tryingAgain: "It did not get through. Trying again soon…",
  waitingForLine: "Waiting for a connection…",
  // Under the bar while photographs are being sent. The second is for as long as closing the app would lose one.
  mayLeave: "You can close this and look around, or close the app. What is left is sent the next time you open it.",
  stayOpen: "You can close this and look around, but keep the app open for now.",
  signedOut: "You are signed out. Sign in, then add this photograph again.",
  leftOut: (count: number) =>
    count === 1 ? "1 photograph could not be added. The reason is under it." : `${count} photographs could not be added. The reason is under each.`,
  submit: "Add photograph",
} as const;
