import { notices } from "./copy/notices.ts";

// The tag email: its words, and where it is sent through. It says what the notice says. The photograph is never attached; the
// email only links to it, and to the switch in Settings that stops these emails.
const happened = (name: string) => `${notices.tagged(name)} on Ajinkyans`;
export const tagEmailCopy = {
  subject: happened,
  text: (name: string, links: { photo: string; stop: string }) =>
    `${happened(name)}.\n\nSign in to view it: ${links.photo}\n\nThe photograph is not attached.\n\nTo stop these emails, switch them off here: ${links.stop}`,
};

// The address that takes several emails in one request (up to 100).
export const tagEmailSender = { endpoint: "https://api.resend.com/emails/batch", timeoutMs: 10_000 } as const;
