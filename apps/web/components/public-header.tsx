import Link from "next/link";
import { copy } from "@/content/copy";
import { HeaderBar } from "./header-bar";

// The header on the landing and sign-in pages: drawn on the server, with no script of its own. It only ever shows to
// someone who is not signed in (those pages send everyone else on), so it offers sign-in and nothing else.
export function PublicHeader() {
  return (
    <HeaderBar>
      <nav className="flex flex-wrap items-center justify-end gap-2 text-base">
        <Link className="inline-flex min-h-touch items-center" href="/login">
          {copy.signIn}
        </Link>
      </nav>
    </HeaderBar>
  );
}
