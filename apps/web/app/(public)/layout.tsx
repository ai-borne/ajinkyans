import { PageShell } from "@/components/page-shell";
import { PublicHeader } from "@/components/public-header";

// The sign-in, rules and privacy pages (the landing page has its own, ../(home)/layout.tsx). Drawn on the server, and they
// send no provider, Supabase client, query cache or toast code to the browser: that is the member layout's job (lib/public-pages-boundary.test.ts holds this).
export const dynamic = "force-dynamic";

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <PageShell header={<PublicHeader />}>{children}</PageShell>;
}
