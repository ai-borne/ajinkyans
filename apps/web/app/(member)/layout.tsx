import { AppProviders } from "@/components/providers";
import { BottomTabs } from "@/components/bottom-tabs";
import { PageShell } from "@/components/page-shell";
import { SiteHeader } from "@/components/site-header";
import { hasArchiveAccess } from "@ajinkyans/core";
import { browserConfig } from "@/lib/browser-config";
import { workerEnv } from "@/lib/env";
import { unreadCount } from "@/lib/notices";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

// Everything a signed-in member needs and a visitor does not: the providers (Supabase client, query cache, toasts),
// the header with the member's menu, and the tab bar. The pages in this group check the sign-in themselves.
export default async function MemberLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const viewer = await getViewer();
  const open = hasArchiveAccess(viewer.profile?.status, viewer.vouchingEnabled);
  const unread = open && viewer.userId ? await unreadCount(viewer.userId) : 0;
  return (
    <AppProviders config={browserConfig(workerEnv())}>
      <PageShell
        className={open ? "max-md:pb-tab-bar" : undefined}
        header={
          <SiteHeader
            role={viewer.profile?.role ?? null}
            open={open}
            signedIn={viewer.userId != null}
            hasProfile={viewer.profile != null}
            unread={unread}
            vouchingEnabled={viewer.vouchingEnabled}
            captainReview={viewer.captainReview}
          />
        }
        tabs={<BottomTabs member={open} passoutYear={viewer.profile?.passout_year ?? null} />}
      >
        {children}
      </PageShell>
    </AppProviders>
  );
}
