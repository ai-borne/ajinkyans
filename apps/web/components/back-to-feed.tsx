import Link from "next/link";
import { copy } from "@/content/copy";
import { MEMBER_PATHS } from "@/lib/member-nav";

// The first line of a photograph's own page. Its outline has it too, so the picture's place below does not move.
export function BackToFeed() {
  return (
    <Link href={MEMBER_PATHS.feed} className="text-base text-accent">
      {copy.photo.back}
    </Link>
  );
}
