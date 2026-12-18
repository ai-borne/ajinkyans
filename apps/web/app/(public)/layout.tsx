import { PageShell } from "@/components/page-shell";
import { PublicHeader } from "@/components/public-header";

// The landing page and the sign-in page. Drawn on the server, and they send no provider, Supabase client, query cache
// or toast code to the browser: that is the member layout's job (lib/public-pages-boundary.test.ts holds this).
export const dynamic = "force-dynamic";

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <PageShell header={<PublicHeader />}>{children}</PageShell>;
}
