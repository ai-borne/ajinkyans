import { PageShell } from "@/components/page-shell";
import { PublicHeader } from "@/components/public-header";
import { copy } from "@/content/copy";

// The landing page alone. Like the other public pages (../(public)/layout.tsx) it is drawn on the server and sends no member
// code, but its footer has a short line of its own. The full independence notice is under the pages the footer links to.
export const dynamic = "force-dynamic";

export default function HomeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <PageShell header={<PublicHeader />} notice={copy.home.notice}>
      {children}
    </PageShell>
  );
}
