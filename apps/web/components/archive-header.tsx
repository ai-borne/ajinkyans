import { Plus, SlidersHorizontal, Share2 } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { PageTitle } from "./ui/page-title";

type HeaderProps = {
  title: string;
  // Gives the title a line of its own on a phone, for a title too long to share one.
  stacked?: boolean;
};

// The row above the grid on the Feed, a Batch page and Me: the title, then the buttons. Whether they share a line on a phone must
// not hang on a pixel or two, or the grid jumps when the app's own font arrives: so a long title is stacked, and the buttons
// are closer together and a little narrower there, which leaves room to spare.
export function ArchiveHeader({ title, stacked = false, children }: HeaderProps & { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-grid-1 gap-y-grid-2 sm:gap-x-grid-2">
      <PageTitle className={cn(stacked && "max-sm:basis-full")}>{title}</PageTitle>
      <div className="flex flex-wrap items-center gap-grid-1 max-sm:[&>:is(button,span)]:px-3 sm:gap-grid-2">{children}</div>
    </div>
  );
}

export function ShareFace() {
  return (
    <>
      <Share2 aria-hidden="true" className="size-5" />
      {copy.share.open}
    </>
  );
}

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
      {copy.profile.addPhotograph}
    </>
  );
}

// The same row before the screen is here. The buttons' room is kept, unseen and unheard, so the grid below starts where it stays.
export function ArchiveHeaderOutline({ title, stacked, faces = [ShareFace, FilterFace] }: HeaderProps & { faces?: readonly ComponentType[] }) {
  return (
    <ArchiveHeader title={title} stacked={stacked}>
      {faces.map((Face, index) => (
        <Button key={index} asChild variant="outline" className="invisible">
          <span aria-hidden="true">
            <Face />
          </span>
        </Button>
      ))}
    </ArchiveHeader>
  );
}
