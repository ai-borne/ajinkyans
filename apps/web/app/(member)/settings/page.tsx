import Link from "next/link";
import { BlockedList } from "@/components/blocked-list";
import { ContactLine } from "@/components/contact-line";
import { DevicePhotosSetting } from "@/components/device-photos-setting";
import { DeleteAccount } from "@/components/delete-account";
import { ProfileForm } from "@/components/profile-form";
import { ShareLinksList } from "@/components/share-links-list";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemePicker } from "@/components/theme-picker";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { settingsBlocks } from "@/lib/settings-sections";
import { requireVouched } from "@/lib/viewer";
import { PageTitle } from "@/components/ui/page-title";
import { SectionTitle } from "@/components/ui/section-title";

export const metadata = { title: copy.nav.settings, robots: { index: false, follow: false } };

// The Settings tab: the profile form, the theme, the photographs kept on this device, the members they have blocked, their own family links, the pages the
// member's role opens, the rules, privacy and contact, and last the account: Sign out, then Delete my account. Which sections
// show is decided in lib/settings-sections.ts; the pages it links to check the member again on the server.
export default async function SettingsPage() {
  const viewer = await requireVouched();
  const profile = viewer.profile!;
  const blocks = settingsBlocks({ role: profile.role, vouchingEnabled: viewer.vouchingEnabled });
  return (
    <main className="grid max-w-reading gap-grid-4">
      <PageTitle>{copy.nav.settings}</PageTitle>
      {blocks.map((section) => {
        switch (section.kind) {
          case "profile":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <SectionTitle>{section.title}</SectionTitle>
                <p className="text-small text-text-muted">{copy.profile.locked(profile.school_number)}</p>
                <ProfileForm mode="edit" profile={profile} />
              </section>
            );
          case "appearance":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <SectionTitle>{section.title}</SectionTitle>
                <ThemePicker />
              </section>
            );
          case "device-photos":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <SectionTitle>{section.title}</SectionTitle>
                <DevicePhotosSetting memberId={profile.id} />
              </section>
            );
          case "blocked":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <SectionTitle>{section.title}</SectionTitle>
                <BlockedList />
              </section>
            );
          case "places":
            return (
              <nav key={section.id} aria-label={section.title}>
                <ul className="grid gap-grid-1">
                  {section.links.map((link) => (
                    <li key={link.id}>
                      <Link className="touch-target text-base text-action" href={link.href}>
                        {link.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            );
          case "family-links":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <SectionTitle>{section.title}</SectionTitle>
                <ShareLinksList />
              </section>
            );
          case "help":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <SectionTitle>{section.title}</SectionTitle>
                <ul className="grid gap-grid-1">
                  {section.links.map((link) => (
                    <li key={link.id}>
                      <Link className="touch-target text-base text-action" href={link.href}>
                        {link.title}
                      </Link>
                    </li>
                  ))}
                </ul>
                <ContactLine {...section.contact} />
                <p className="text-small text-text-muted">{section.notice}</p>
              </section>
            );
          case "account":
            return (
              <section key={section.id} className="grid gap-grid-2">
                <SectionTitle>{section.title}</SectionTitle>
                <SignOutButton label={section.signOut} />
                <DeleteAccount schoolNumber={profile.school_number} siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} />
              </section>
            );
        }
      })}
    </main>
  );
}
