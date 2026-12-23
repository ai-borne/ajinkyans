import { SlidersHorizontal, Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { Button } from "./ui/button";

// The row above the grid on the Feed and a Batch page: the title, then the buttons.
export function ArchiveHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-grid-2">
      <h1 className="text-4xl text-heading">{title}</h1>
      <div className="flex flex-wrap items-center gap-grid-2">{children}</div>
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

// The same row before the screen is here. The buttons' room is kept, unseen and unheard, so the grid below starts where it stays.
export function ArchiveHeaderOutline({ title }: { title: string }) {
  return (
    <ArchiveHeader title={title}>
      {[ShareFace, FilterFace].map((Face, index) => (
        <Button key={index} asChild variant="outline" className="invisible">
          <span aria-hidden="true">
            <Face />
          </span>
        </Button>
      ))}
    </ArchiveHeader>
  );
}
