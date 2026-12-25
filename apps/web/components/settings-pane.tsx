import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { copy } from "@/content/copy";
import { MEMBER_PATHS } from "@/lib/member-nav";
import { PageTitle } from "./ui/page-title";

// One section of Settings under its title. At its own address the title is the page's, and a phone, which has no list beside it,
// gets the way back to the list. Beside the list at /settings (`besideList`) the page's title is the list's.
export function SettingsPane({ title, besideList = false, children }: { title: string; besideList?: boolean; children: ReactNode }) {
  return (
    <div className="grid max-w-reading gap-grid-3">
      <div className="grid justify-items-start gap-grid-1">
        {besideList ? null : (
          <Link href={MEMBER_PATHS.settings} className="touch-target gap-1 text-base text-accent md:hidden">
            <ChevronLeft aria-hidden="true" className="-ml-1 size-5 shrink-0" />
            {copy.settings.back}
          </Link>
        )}
        <PageTitle as={besideList ? "h2" : undefined}>{title}</PageTitle>
      </div>
      {children}
    </div>
  );
}
