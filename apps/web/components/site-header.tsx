import Link from "next/link";
import { copy } from "@/content/copy";
import { HeaderBar } from "./header-bar";
import { SignOutButton } from "./sign-out-button";

// The header for someone signed in who is not a member yet: the next step (finish the profile, or see the waiting
// page), or Sign in. Members get the app header (components/app-header.tsx) instead.
export function SiteHeader({ signedIn, hasProfile }: { signedIn: boolean; hasProfile: boolean }) {
  return (
    <HeaderBar>
      <nav className="flex flex-wrap items-center justify-end gap-2 text-base">
        {hasProfile ? (
          <Link className="touch-target" href="/waiting">
            {copy.nav.waiting}
          </Link>
        ) : signedIn ? (
          <Link className="touch-target" href="/onboarding">
            {copy.home.finish}
          </Link>
        ) : (
          <Link className="touch-target" href="/login">
            {copy.signIn}
          </Link>
        )}
        {hasProfile ? <SignOutButton label={copy.signOut} /> : null}
      </nav>
    </HeaderBar>
  );
}
