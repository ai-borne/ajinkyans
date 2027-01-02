import Link from "next/link";
import type { Profile, SignInProvider } from "@ajinkyans/core";
import type { AccountReturn } from "@/lib/account-return";
import { workerEnv } from "@/lib/env";
import type { SettingsPage } from "@/lib/settings-sections";
import { offeredProviders } from "@/lib/sign-in-providers";
import { BlockedList } from "./blocked-list";
import { ConnectSignIns } from "./connect-sign-ins";
import { ContactLine } from "./contact-line";
import { DeleteAccount } from "./delete-account";
import { DevicePhotosSetting } from "./device-photos-setting";
import { EmailsSetting } from "./emails-setting";
import { ProfileEditForm } from "./profile-edit-form";
import { ShareLinksList } from "./share-links-list";
import { SignOutButton } from "./sign-out-button";
import { ThemePicker } from "./theme-picker";

type Props = { section: SettingsPage; profile: Profile; signIns: readonly SignInProvider[]; back?: AccountReturn | null };

// What each section of Settings holds. Which sections there are is decided in lib/settings-sections.ts.
export function SettingsSection({ section, profile, signIns, back = null }: Props) {
  switch (section.kind) {
    case "profile":
      return <ProfileEditForm profile={profile} />;
    case "appearance":
      return <ThemePicker />;
    case "emails":
      return <EmailsSetting />;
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
          <ConnectSignIns signIns={signIns} offered={offeredProviders(workerEnv())} back={back} />
          <DeleteAccount schoolNumber={profile.school_number} siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} apple={signIns.includes("apple")} back={back} />
        </div>
      );
  }
}
