import { NotFoundMessage } from "@/components/not-found-message";
import { PageShell } from "@/components/page-shell";
import { PublicHeader } from "@/components/public-header";

// For an address that is no page at all. Drawn on the server for everyone. It does not look anyone up, so a missing page
// costs no sign-in check, and it loads no member code. A missing photograph or batch has its own, inside the member frame
// (app/(member)/not-found.tsx).
export default function NotFound() {
  return (
    <PageShell header={<PublicHeader />}>
      <NotFoundMessage />
    </PageShell>
  );
}
