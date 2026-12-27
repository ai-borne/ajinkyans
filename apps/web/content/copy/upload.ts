const addedCount = (done: number, total: number) =>
  `${done} of ${total} ${total === 1 ? "photograph" : "photographs"} added`;

export const upload = {
  title: "New post",
  // In full until the first upload from this device, and in one line after that. Both lead to the privacy page.
  privacy: "The original file stays on your device. Only smaller copies, without location or camera details, are sent and stored privately.",
  privacyShort: "Sent without the location.",
  privacyLink: "Privacy",
  pick: "Choose photographs",
  pickMore: "Add more photographs",
  details: "More details",
  drop: "Drop photographs here, or choose files",
  batch: "Batch (pass-out year)",
  // The batch filled in, on one line, and the way to another.
  batchLine: (year: string) => `Batch ${year}`,
  change: "Change",
  changeBatch: "Change the batch",
  house: "House",
  occasion: "Occasion",
  note: "Caption",
  notePlaceholder: "Shown with the photograph",
  tags: "Tag people by school number",
  tagPlaceholder: "1204, 1188",
  choose: "Choose a photograph",
  tooLarge: (megabytes: number) => `Photographs must be ${megabytes} MB or smaller`,
  shrinkFailed: "This photograph could not be made small enough to add",
  unreadable: "This device could not read that photograph",
  failed: "Upload failed",
  added: "Photograph added",
  // The number stays on one line with its word, where there is little room.
  addedMany: (count: number) => `${count}\u00a0photographs added`,
  addedArchive: "Photograph added. It is in the archive.",
  addedManyArchive: (count: number) => `${count} photographs added. They are in the archive.`,
  addedHeld: "Photograph added. You can see it now. Your batch can see it once an admin approves it.",
  addedManyHeld: (count: number) =>
    `${count} photographs added. You can see them now. Your batch can see them once an admin approves them.`,
  // The same, short, for the message that comes when the sheet is closed. View is beside it, so it says nothing of where they are.
  news: {
    held: "Photograph added. Your batch can see it once an admin approves it.",
    heldMany: (count: number) => `${count} photographs added. Your batch can see them once an admin approves them.`,
    // After the ones the batch can see already.
    heldToo: (count: number) => `Your batch can see ${count} more once an admin approves ${count === 1 ? "it" : "them"}.`,
  },
  heic: "This phone or computer cannot open HEIC, the kind of photograph an iPhone takes. Save it as a JPEG and choose that, or add it from the iPhone.",
  // Only when the part of the app that opens a HEIC did not arrive, though asked for again.
  heicNotOpened: "The part of the app that opens this kind of photograph did not arrive, so it was not added. Choose Retry. If that does not help, close the app, open it and choose the photograph again.",
  // Only when the part of the app that reads dates did not arrive, though asked for again. A photograph that has no date is simply added.
  dateNotRead: "The date of this photograph could not be read, so it was not added. Choose Retry. If that does not help, close the app, open it and choose the photograph again.",
  // One kept since an earlier visit, when the phone itself has cleared it away.
  copyGone: "This photograph is no longer on this phone. Choose it again to add it.",
  rowFailed: "That photograph was not added",
  // Said once for a post, however many of its photographs are affected.
  tagsNotSaved: "Added, but the school numbers were not saved. Open the photograph to add them again.",
  // Under the row of photographs, for one that has something wrong with it.
  problem: (position: number, reason: string) => `Photograph ${position}: ${reason}`,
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
  // In the message at the end, with the sheet closed.
  view: "View",
  viewArchive: "Open the archive",
  viewPhoto: "Open the photograph",
  busy: "Uploading…",
  // Every byte has left the phone, and the server is looking at the photograph.
  checking: "Checking photograph…",
  tryingAgain: "It did not get through. Trying again soon…",
  waitingForLine: "Waiting for a connection…",
  waitingForCheck: "Waiting for the check…",
  // Rare: only for a member who has added a great many photographs. The check itself is Cloudflare's, and is drawn under the first line.
  check: "You have added a lot of photographs. A quick check that a person is here, and the rest are added.",
  checkFailed: "The check did not go through.",
  checkAgain: "Try the check again",
  // Under the bar while photographs are being sent. The second is for as long as closing the app would lose one.
  mayLeave: "You can close this and look around, or close the app. What is left is sent the next time you open it.",
  stayOpen: "You can close this and look around, but keep the app open for now.",
  signedOut: "You are signed out. Sign in, then add this photograph again.",
  leftOut: (count: number) =>
    count === 1 ? "1 photograph could not be added." : `${count} photographs could not be added.`,
  // Photographs chosen while the ones of an earlier visit had just begun to go.
  notNow: "Your earlier photographs are still being added. Choose these again when they are done.",
  submit: (count: number) => (count === 0 ? "Post" : `Post ${count} ${count === 1 ? "photograph" : "photographs"}`),
} as const;
