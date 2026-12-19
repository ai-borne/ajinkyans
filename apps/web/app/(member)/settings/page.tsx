import Link from "next/link";
import { ProfileForm } from "@/components/profile-form";
import { ReplaceFamilyLink } from "@/components/replace-family-link";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemePicker } from "@/components/theme-picker";
import { copy } from "@/content/copy";
import { settingsBlocks } from "@/lib/settings-sections";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.nav.settings, robots: { index: false, follow: false } };

const heading = "text-2xl text-heading";

// The Settings tab: the profile form, the theme, the pages the member's role opens, an admin's family link, and Sign out last. Which sections
// show is decided in lib/settings-sections.ts; the pages it links to check the member again on the server.
export default async function SettingsPage() {
  const viewer = await requireVouched();
  const profile = viewer.profile!;
  const blocks = settingsBlocks({ role: profile.role, vouchingEnabled: viewer.vouchingEnabled, captainReview: viewer.captainReview });
  return (
    <main className="grid max-w-2xl gap-grid-4">
      <h1 className="text-4xl text-heading">{copy.nav.settings}</h1>
      {blocks.map((section) => {
        switch (section.kind) {
          case "profile":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <h2 className={heading}>{section.title}</h2>
                <p className="text-small text-text-muted">{copy.profile.locked(profile.school_number)}</p>
                <ProfileForm mode="edit" profile={profile} />
              </section>
            );
          case "appearance":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <h2 className={heading}>{section.title}</h2>
                <ThemePicker />
              </section>
            );
          case "places":
            return (
              <nav key={section.id} aria-label={section.title}>
                <ul className="grid gap-grid-1">
                  {section.links.map((link) => (
                    <li key={link.id}>
                      <Link className="inline-flex min-h-touch items-center text-base text-action" href={link.href}>
                        {link.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            );
          case "admin":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <h2 className={heading}>{section.title}</h2>
                <ReplaceFamilyLink />
              </section>
            );
          case "account":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <h2 className={heading}>{section.title}</h2>
                <SignOutButton label={section.signOut} />
              </section>
            );
        }
      })}
    </main>
  );
}
