import { DISCLAIMER } from "@/content/copy";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-brass/40 peer-has-[[data-home]]:mt-4">
      <p className="mx-auto max-w-6xl px-4 py-8 text-small leading-6 text-text-muted">{DISCLAIMER}</p>
    </footer>
  );
}
