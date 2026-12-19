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
  familyLink: "Share family link",
  familyNote: "Anyone with this link can see the archive's photographs without signing in.",
  whatsappBatch: "Tell your batch on WhatsApp",
  whatsappNote: "Opens WhatsApp with a message and the batch page.",
  invite: (year: number) => `Photographs from the ${year} batch are in the Ajinkyans archive. Members can see them here:`,
  copied: "Link copied.",
  blocked: "This browser did not let us copy. Copy the link below.",
  failed: "Could not share that link.",
  linkLabel: "Link to copy",
} as const;
