import Link from "next/link";
import { copy } from "@/content/copy";
import { MEMBER_PATHS } from "@/lib/member-nav";
import { PageTitle } from "./ui/page-title";

// How a photograph's own page starts: its title, and the way back. The picture is the page, so the title is only for those who
// hear the page or move by its headings. The page's outline starts the same way, so the picture's place below does not move.
export function PhotoPageTop() {
  return (
    <>
      <PageTitle className="sr-only">{copy.meta.photo}</PageTitle>
      <Link href={MEMBER_PATHS.feed} className="touch-target text-base text-accent">
        {copy.photo.back}
      </Link>
    </>
  );
}
