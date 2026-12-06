import Link from "next/link";
import type { Profile } from "@ajinkyans/core";

export function SiteHeader({ profile, unread }: { profile: Profile | null; unread: number }) {
  return (
    <header className="border-b border-maroon-800/10 bg-cream-50">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="font-serif text-xl text-maroon-800">
          Ajinkyans
        </Link>
        {profile?.status === "vouched" ? (
          <nav className="flex flex-wrap items-center gap-3 text-sm">
            <Link href="/archive">Archive</Link>
            <Link href="/upload">Upload</Link>
            <Link href="/directory">Directory</Link>
            <Link href="/notifications">Notices{unread > 0 ? ` (${unread})` : ""}</Link>
            <Link href="/me">{profile.username}</Link>
            {profile.role === "admin" ? <Link href="/admin">Captains</Link> : null}
            <form action="/auth/sign-out" method="post">
              <button className="text-maroon-800" type="submit">
                Sign out
              </button>
            </form>
          </nav>
        ) : (
          <nav className="flex items-center gap-3 text-sm">
            {profile ? <Link href="/waiting">Waiting</Link> : <Link href="/login">Sign in</Link>}
            {profile ? (
              <form action="/auth/sign-out" method="post">
                <button className="text-maroon-800" type="submit">
                  Sign out
                </button>
              </form>
            ) : null}
          </nav>
        )}
      </div>
    </header>
  );
}
