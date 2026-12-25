import Link from "next/link";
import type { Profile } from "@ajinkyans/core";
import { workerEnv } from "@/lib/env";
import type { SettingsPage } from "@/lib/settings-sections";
import { BlockedList } from "./blocked-list";
import { ContactLine } from "./contact-line";
import { DeleteAccount } from "./delete-account";
import { DevicePhotosSetting } from "./device-photos-setting";
import { ProfileEditForm } from "./profile-edit-form";
import { ShareLinksList } from "./share-links-list";
import { SignOutButton } from "./sign-out-button";
import { ThemePicker } from "./theme-picker";

// What each section of Settings holds. Which sections there are is decided in lib/settings-sections.ts.
export function SettingsSection({ section, profile }: { section: SettingsPage; profile: Profile }) {
  switch (section.kind) {
    case "profile":
      return <ProfileEditForm profile={profile} />;
    case "appearance":
      return <ThemePicker />;
    case "device-photos":
      return <DevicePhotosSetting memberId={profile.id} />;
    case "blocked":
      return <BlockedList />;
    case "family-links":
      return <ShareLinksList />;
    case "help":
      return (
        <div className="grid gap-grid-2">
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
        </div>
      );
    case "account":
      return (
        <div className="grid justify-items-start gap-grid-2">
          <SignOutButton label={section.signOut} />
          <DeleteAccount schoolNumber={profile.school_number} siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} />
        </div>
      );
  }
}
