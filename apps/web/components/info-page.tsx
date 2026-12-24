import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { ContactLine } from "./contact-line";
import { PageTitle } from "./ui/page-title";
import { SectionTitle } from "./ui/section-title";

export type InfoPageWords = {
  title: string;
  lede: string;
  sections: readonly { title: string; body: string }[];
  contact: string;
};

// A public page of plain words, the community rules and the privacy page: a title, an opening line, a heading and a
// paragraph for each section, and the contact address. Drawn on the server from the content files, with no member code.
export function InfoPage({ words }: { words: InfoPageWords }) {
  return (
    <main className="grid max-w-reading gap-grid-4">
      <PageTitle>{words.title}</PageTitle>
      <p className="text-lg leading-7 text-text">{words.lede}</p>
      {words.sections.map((section) => (
        <section key={section.title} className="grid gap-grid-1">
          <SectionTitle>{section.title}</SectionTitle>
          <p className="text-base leading-7 text-text">{section.body}</p>
        </section>
      ))}
      <ContactLine label={words.contact} address={CONTACT_EMAIL} href={contactHref} />
    </main>
  );
}
