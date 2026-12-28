import { likes } from "./copy/likes.ts";
import { notices } from "./copy/notices.ts";

// The tag email: its words, and where it is sent through. It says what the notice says. The photograph is never attached; the
// email only links to it.
const happened = (name: string) => `${notices.tagged(name)} on Ajinkyans`;
export const tagEmailCopy = {
  someone: likes.someone,
  subject: happened,
  text: (name: string, link: string) => `${happened(name)}.\n\nSign in to view it: ${link}\n\nThe photograph is not attached.`,
};

// The address that takes several emails in one request (up to 100).
export const tagEmailSender = { endpoint: "https://api.resend.com/emails/batch", timeoutMs: 10_000 } as const;
