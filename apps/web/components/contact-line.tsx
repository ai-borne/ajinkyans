// The contact sentence and the one address as a mailto: link. The address and the link come from content/contact.ts,
// through whoever draws this; the label is the page's own sentence from the content files.
export function ContactLine({ label, address, href }: { label: string; address: string; href: string }) {
  return (
    <p className="text-base text-text">
      {label}{" "}
      <a className="touch-target text-action underline underline-offset-2" href={href}>
        {address}
      </a>
    </p>
  );
}
