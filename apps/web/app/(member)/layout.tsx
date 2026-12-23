import { AppProviders } from "@/components/providers";
import { AppHeader } from "@/components/app-header";
import { BottomTabs } from "@/components/bottom-tabs";
import { type MemberFrame, MemberShell } from "@/components/member-shell";
import { SiteHeader } from "@/components/site-header";
import { hasArchiveAccess } from "@ajinkyans/core";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { isPlaceholderRequest } from "@/lib/placeholder-request-server";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

// The header (the app header with the bell and avatar for members, the next step for anyone else), and the tab bar with
// room left under the page for it and the phone's bottom edge.
async function memberFrame(): Promise<MemberFrame> {
  const viewer = await getViewer();
  const open = hasArchiveAccess(viewer.profile?.status, viewer.vouchingEnabled);
  const unread = open && viewer.userId ? viewer.unread : 0;
  const profile = viewer.profile;
  const passoutYear = profile?.passout_year ?? null;
  return {
    className: open ? "max-md:pb-tab-bar" : undefined,
    header:
      open && profile ? (
        <AppHeader member={{ id: profile.id, username: profile.username, passoutYear }} unread={unread} />
      ) : (
        <SiteHeader signedIn={viewer.userId != null} hasProfile={profile != null} />
      ),
    tabs: <BottomTabs member={open} passoutYear={passoutYear} />,
  };
}

// Everything a signed-in member needs and a visitor does not: the providers (Supabase client, query cache, toasts) and the
// frame around the page. The pages in this group check the sign-in themselves. The frame is handed on unfinished: waiting for
// it here would hold back the page's own layout, and what that reads could not be read at the same time.
export default async function MemberLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const frame = (await isPlaceholderRequest()) ? null : memberFrame();
  return (
    <AppProviders config={browserConfig(workerEnv())}>
      <MemberShell frame={frame}>{children}</MemberShell>
    </AppProviders>
  );
}
