// The tag email: its words, and where it is sent through. The photograph is never attached; the email only links to it.
export const tagEmailCopy = {
  subject: (schoolNumber: string) => `School No. ${schoolNumber} was tagged on Ajinkyans`,
  text: (schoolNumber: string, link: string) =>
    `A batchmate tagged School No. ${schoolNumber} in a photograph on Ajinkyans.\n\nSign in to view it: ${link}\n\nThe photograph is not attached.`,
};

// The address that takes several emails in one request (up to 100).
export const tagEmailSender = { endpoint: "https://api.resend.com/emails/batch", timeoutMs: 10_000 } as const;
