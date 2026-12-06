import Link from "next/link";
import type { Profile } from "@ajinkyans/core";
import { copy } from "@/content/copy";

export function SiteHeader({ profile, unread }: { profile: Profile | null; unread: number }) {
  return (
    <header className="border-b border-maroon-800/10 bg-cream-50">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="font-serif text-xl text-maroon-800">
          {copy.brand}
        </Link>
        {profile?.status === "vouched" ? (
          <nav className="flex flex-wrap items-center gap-3 text-sm">
            <Link href="/archive">{copy.nav.archive}</Link>
            <Link href="/upload">{copy.nav.upload}</Link>
            <Link href="/directory">{copy.nav.directory}</Link>
            <Link href="/notifications">{unread > 0 ? copy.nav.noticesCount(unread) : copy.nav.notices}</Link>
            <Link href="/me">{profile.username}</Link>
            {profile.role === "admin" ? <Link href="/admin">{copy.nav.captains}</Link> : null}
            <form action="/auth/sign-out" method="post">
              <button className="text-maroon-800" type="submit">
                {copy.signOut}
              </button>
            </form>
          </nav>
        ) : (
          <nav className="flex items-center gap-3 text-sm">
            {profile ? <Link href="/waiting">{copy.nav.waiting}</Link> : <Link href="/login">{copy.signIn}</Link>}
            {profile ? (
              <form action="/auth/sign-out" method="post">
                <button className="text-maroon-800" type="submit">
                  {copy.signOut}
                </button>
              </form>
            ) : null}
          </nav>
        )}
      </div>
    </header>
  );
}
