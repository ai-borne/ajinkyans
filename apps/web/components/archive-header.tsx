import { Plus, SlidersHorizontal, Share2 } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { copy } from "@/content/copy";
import { PHOTO_LAYOUTS, type PhotoLayout } from "@/lib/photo-layout";
import { PHOTO_BAR } from "@/lib/photo-place";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { choiceClass } from "./ui/choice";
import { PageTitle } from "./ui/page-title";

type HeaderProps = { title: string };

// The two halves of the Grid or Single switch, drawn as one. The outline below has the same, to keep its room.
const half = "min-w-touch justify-center px-3";
export const layoutChoiceClass: Record<PhotoLayout, string> = {
  grid: cn(half, "rounded-r-none border-r-0"),
  single: cn(half, "rounded-l-none"),
};

// The title over a list of photographs on the Feed, a Batch page and Me, then its buttons: how the photographs are laid out,
// Share, and Filter or Add. The buttons stay at the top of the screen as the photographs go by (photo-bar). On a phone the title
// has a line of its own, and the buttons are close together and short of words: whether they fit one line must not hang on a
// pixel or two, or the grid jumps when the app's own font arrives.
export function ArchiveHeader({ title, children }: HeaderProps & { children: ReactNode }) {
  return (
    <div {...{ [PHOTO_BAR]: "" }} className="photo-bar photo-bar-titled flex flex-wrap items-center justify-between gap-x-grid-2 gap-y-grid-2">
      <PageTitle className="max-md:basis-full">{title}</PageTitle>
      <div className="flex flex-wrap items-center gap-grid-1 max-sm:[&>:is(button,span)]:px-3 sm:gap-grid-2">{children}</div>
    </div>
  );
}

// `compact` leaves only the icon in sight on a phone, for a row that has to hold more than Share. Its name stays.
export function ShareFace({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <Share2 aria-hidden="true" className="size-5" />
      <span className={cn(compact && "max-sm:sr-only")}>{copy.share.open}</span>
    </>
  );
}

const CompactShareFace = () => <ShareFace compact />;

export function FilterFace() {
  return (
    <>
      <SlidersHorizontal aria-hidden="true" className="size-5" />
      {copy.archive.filter}
    </>
  );
}

export function AddFace() {
  return (
    <>
      <Plus aria-hidden="true" className="size-5" />
      <span className="max-lg:sr-only">{copy.profile.addPhotograph}</span>
      <span aria-hidden="true" className="lg:hidden">
        {copy.profile.add}
      </span>
    </>
  );
}

// The same row before the screen is here. The buttons' room is kept, unseen and unheard, so the grid below starts where it stays.
export function ArchiveHeaderOutline({ title, last: Last = FilterFace }: HeaderProps & { last?: ComponentType }) {
  return (
    <ArchiveHeader title={title}>
      <div aria-hidden="true" className="invisible flex">
        {PHOTO_LAYOUTS.map((value) => (
          <span key={value} className={cn(choiceClass, layoutChoiceClass[value])}>
            {copy.archive.layouts[value]}
          </span>
        ))}
      </div>
      {[CompactShareFace, Last].map((Face, index) => (
        <Button key={index} asChild variant="outline" className="invisible">
          <span aria-hidden="true">
            <Face />
          </span>
        </Button>
      ))}
    </ArchiveHeader>
  );
}
