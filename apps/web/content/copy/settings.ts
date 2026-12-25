import { status } from "./status.ts";

// Settings: a list, and a page for each section. The list's own title is copy.nav.settings.
export const settings = {
  loading: "Loading your settings…",
  // What a screen reader calls the list, and the way back to it from a section on a phone.
  list: "Settings sections",
  back: "Back to Settings",
  profile: "Profile",
  appearance: "Appearance",
  account: "Account",
  // The photographs kept on this device (lib/device-photos.ts). How long they are kept is passed in (DEVICE_PHOTO_DAYS in
  // @ajinkyans/core). The four sentences that take turns as the status are each short enough for one line on a phone.
  devicePhotos: {
    title: "Photos on this device",
    lede: (days: number) =>
      `Photographs you have seen are kept on this device for up to ${days} days, so they open at once. Signing out removes them.`,
    keep: "Keep photographs on this device",
    checking: "Checking the space used…",
    used: (count: number, megabytes: number) =>
      `${count === 1 ? "1 photograph" : `${count.toLocaleString("en-IN")} photographs`}, ${megabytes < 1 ? "less than 1 MB" : `${megabytes} MB`}`,
    none: "No photographs are kept here.",
    unsupported: "This browser cannot keep photographs.",
    remove: "Remove them now",
  },
  // The rules, the privacy page and the contact address, for every member.
  help: "Help",
  contact: "Questions or concerns? Write to",
  // Account, "Delete my account": the sheet that says what will go, asks for the school number, and deletes. The counts
  // come from the database's preview, photographs first. The last-admin sentence is also the server's refusal.
  deleteAccount: {
    open: "Delete my account",
    title: "Delete your account",
    warning: "This cannot be undone. Your account goes, and with it:",
    listLabel: "What will be deleted",
    photographs: (count: number) =>
      count === 1 ? "1 photograph you posted, with its tags and likes" : `${count} photographs you posted, with their tags and likes`,
    likes: (count: number) => (count === 1 ? "1 like you gave" : `${count} likes you gave`),
    links: (count: number) => (count === 1 ? "1 family link that still works" : `${count} family links that still work`),
    // Photographs on this device that were never added, so the counts above leave them out.
    notSent: (count: number) => `${status.notSent(count)} ${count === 1 ? "It" : "They"} will be removed from this device and never added.`,
    loading: "Counting what will be deleted…",
    loadFailed: "Could not count what will be deleted. Close this and try again.",
    lastAdmin: "You are the archive's only admin, so your account cannot be deleted. Another admin is needed first.",
    confirmLabel: "Type your school number to confirm",
    confirm: "Delete my account for good",
    deleting: "Deleting…",
    // While the server deletes the photographs' files a few at a time (Phase 15b), before it deletes the account.
    deletingLeft: (count: number) =>
      count === 1
        ? "Deleting… 1 photograph left. Keep this page open."
        : `Deleting… ${count} photographs left. Keep this page open.`,
    cancel: "Keep my account",
    failed: "Your account was not deleted. Please try again.",
    stopped: "Deleting stopped part-way: some of your photographs were deleted, but your account was kept. Please try again.",
  },
} as const;
