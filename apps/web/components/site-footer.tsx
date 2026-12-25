import Link from "next/link";
import { copy, DISCLAIMER } from "@/content/copy";
import { PUBLIC_PATHS } from "@/lib/public-paths";

// Neither page has a placeholder, so fetching them ahead would cost the server two requests a visit and gain nothing.
export function SiteFooter({ notice = DISCLAIMER }: { notice?: string }) {
  return (
    <footer className="mt-16 border-t border-border-subtle pb-[env(safe-area-inset-bottom)] peer-has-[[data-home]]:mt-4">
      <div className="mx-auto grid max-w-6xl gap-grid-1 px-gutter py-8">
        <nav aria-label={copy.footer.label}>
          <ul className="flex flex-wrap gap-x-grid-3">
            <li>
              <Link prefetch={false} className="touch-target text-small text-action" href={PUBLIC_PATHS.rules}>
                {copy.footer.rules}
              </Link>
            </li>
            <li>
              <Link prefetch={false} className="touch-target text-small text-action" href={PUBLIC_PATHS.privacy}>
                {copy.footer.privacy}
              </Link>
            </li>
          </ul>
        </nav>
        <p className="max-w-reading text-small text-text-muted">{notice}</p>
      </div>
    </footer>
  );
}
