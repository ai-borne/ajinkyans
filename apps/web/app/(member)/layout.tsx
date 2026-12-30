import { AppProviders } from "@/components/providers";
import { AppHeader } from "@/components/app-header";
import { BottomTabs } from "@/components/bottom-tabs";
import { DevicePhotosKeeper } from "@/components/device-photos-keeper";
import { type MemberFrame, MemberShell } from "@/components/member-shell";
import { SignOutFinisher } from "@/components/sign-out-finisher";
import { SiteHeader } from "@/components/site-header";
import { StatusRibbon } from "@/components/status-ribbon";
import { TopBar } from "@/components/top-bar";
import { UploadFab } from "@/components/upload-fab";
import { UploadHost, UploadsOf } from "@/components/upload-host";
import { hasArchiveAccess } from "@ajinkyans/core";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { readPhotoLayout } from "@/lib/photo-layout-server";
import { isPlaceholderRequest } from "@/lib/placeholder-request-server";
import { signOutIsUnfinished } from "@/lib/unfinished-sign-out";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

// The header (the app header with the bell and avatar for members, the next step for anyone else) with the band that says when
// the phone is offline or photographs wait, and the tab bar with
// room left under the page for it and the phone's bottom edge. With the header comes the keeper of the photographs on the device,
// so they always belong to the member the server just looked up, and so do the photographs still to be sent.
async function memberFrame(): Promise<MemberFrame> {
  const viewer = await getViewer();
  const open = hasArchiveAccess(viewer.profile?.status, viewer.vouchingEnabled);
  const memberId = open ? viewer.userId : null;
  const unread = memberId ? viewer.unread : 0;
  const profile = viewer.profile;
  const passoutYear = profile?.passout_year ?? null;
  return {
    className: open ? "max-md:pb-tab-bar" : undefined,
    footer: !open,
    header: (
      <>
        <DevicePhotosKeeper memberId={memberId} />
        {(await signOutIsUnfinished()) ? <SignOutFinisher /> : null}
        <UploadsOf memberId={memberId} passoutYear={passoutYear} />
        {open && profile ? (
          <TopBar>
            <AppHeader member={{ id: profile.id, username: profile.username, passoutYear }} unread={unread} />
            <StatusRibbon />
          </TopBar>
        ) : (
          <>
            <SiteHeader signedIn={viewer.userId != null} hasProfile={profile != null} />
            <StatusRibbon />
          </>
        )}
      </>
    ),
    tabs: (
      <>
        {open ? <UploadFab /> : null}
        <BottomTabs memberId={memberId} passoutYear={passoutYear} />
      </>
    ),
  };
}

// Everything a signed-in member needs and a visitor does not: the providers (Supabase client, query cache, toasts) and the
// frame around the page, with the one upload, which goes on from tab to tab. The pages in this group check the sign-in themselves. The frame is handed on unfinished: waiting for
// it here would hold back the page's own layout, and what that reads could not be read at the same time.
export default async function MemberLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const frame = (await isPlaceholderRequest()) ? null : memberFrame();
  return (
    <AppProviders config={browserConfig(workerEnv())} photoLayout={await readPhotoLayout()}>
      <UploadHost siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""}>
        <MemberShell frame={frame}>{children}</MemberShell>
      </UploadHost>
    </AppProviders>
  );
}
