// "Tell your batch" after an upload, and the one Share sheet on the Feed, Batch, Me and the photo viewer.
export const share = {
  prompt: "Tell your batch about these photographs.",
  button: "Tell your batch",
  message: (count: number, batchYear: number | null) => {
    const what = count === 1 ? "a photograph" : `${count} photographs`;
    const where = batchYear == null ? "the Ajinkyans archive" : `the Ajinkyans archive for the ${batchYear} batch`;
    return `I added ${what} to ${where}. Members can see them here:`;
  },
  open: "Share",
  title: "Share",
  membersLink: "Share link for members",
  membersNote: "Only members who sign in can open it.",
  familyLink: "Share with family",
  // How long a family link lasts is passed in (SHARE_LINK_HOURS in @ajinkyans/core).
  familyNote: (hours: number) => `Anyone with this link can see this batch's photographs for ${hours} hours, without signing in.`,
  familyCopying: "Preparing the family link…",
  familyCopied: (hours: number) => `Family link copied. It works for ${hours} hours.`,
  familyReady: "The family link is ready to copy.",
  familyFailed: "Could not make the family link.",
  familyLimit: "You have too many family links open. Revoke one in Settings, then try again.",
  sendPhoto: "Send this photograph",
  sendPhotoNote: "Sends a screen-size copy with a link to join. Where sharing is not possible, it is saved instead.",
  photoPreparing: "Preparing the photograph…",
  photoText: "A photograph from the Ajinkyans archive. Are you an alumnus? Join here:",
  photoSaved: "Photograph saved to your downloads.",
  photoFailed: "Could not send that photograph.",
  // The saved or sent photograph's file name, before its ending (.webp or .jpg).
  photoFileName: "ajinkyans-photograph",
  whatsappBatch: "Tell your batch on WhatsApp",
  whatsappNote: "Opens WhatsApp with a message and the batch page.",
  invite: (year: number) => `Photographs from the ${year} batch are in the Ajinkyans archive. Members can see them here:`,
  copied: "Link copied.",
  blocked: "This browser did not let us copy. Copy the link below.",
  failed: "Could not share that link.",
  linkLabel: "Link to copy",
} as const;
