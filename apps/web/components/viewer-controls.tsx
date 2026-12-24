import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Info, Minus, Plus, X } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import type { Viewer } from "@/view-models/use-viewer";
import { Button } from "./ui/button";
import { ViewerCaption } from "./viewer-caption";

const round = "viewer-shade rounded-full px-0";

// Everything over the photograph: close, which one it is and the menu at the top; the arrows at its sides; zoom; and its words and
// what can be done with it at the bottom. All of it goes at one tap. It is then only out of sight, so a screen reader still finds it
// and a key that reaches it brings it back. Between the controls a finger touches the photograph.
export function ViewerControls({
  viewer,
  still,
  place,
  menu,
  byline,
  caption,
  actionRow,
  hasPrevious,
  hasNext,
  onClose,
  onPrevious,
  onNext,
  onDetails,
}: {
  viewer: Pick<Viewer, "controlsShown" | "showControls" | "zoomIn" | "zoomOut" | "canZoomIn" | "canZoomOut">;
  still: boolean;
  place: { position: number; count: number } | null;
  menu: ReactNode;
  byline: string;
  caption: string | null;
  actionRow?: ReactNode;
  hasPrevious: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onDetails: () => void;
}) {
  const shown = viewer.controlsShown;
  // The photograph is under all of this, so only the controls themselves take a press, and only while they can be seen.
  const pressable = shown && "pointer-events-auto";
  return (
    <div
      data-viewer-controls=""
      onFocus={viewer.showControls}
      className={cn("pointer-events-none absolute inset-0 flex flex-col justify-between", !shown && "opacity-0", !still && "transition-opacity duration-200")}
    >
      <div className={cn("viewer-row viewer-row-top viewer-shade z-10 grid grid-cols-[1fr_auto_1fr] items-center", pressable)}>
        <Button type="button" variant="viewer" aria-label={copy.archive.close} className="justify-self-start px-0" onClick={onClose}>
          <X aria-hidden="true" className="size-6" />
        </Button>
        <p role="status">{place ? copy.post.place(place.position, place.count) : null}</p>
        <div className="justify-self-end">{menu}</div>
      </div>
      <div className="viewer-arrow left-grid-2">
        <Button type="button" variant="viewer" aria-label={copy.archive.previous} className={cn(round, pressable)} onClick={onPrevious} disabled={!hasPrevious}>
          <ChevronLeft aria-hidden="true" className="size-6" />
        </Button>
      </div>
      <div className="viewer-arrow right-grid-2">
        <Button type="button" variant="viewer" aria-label={copy.archive.next} className={cn(round, pressable)} onClick={onNext} disabled={!hasNext}>
          <ChevronRight aria-hidden="true" className="size-6" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-col gap-grid-3">
        <div className={cn("viewer-zoom viewer-shade flex shrink-0 self-end rounded-full", pressable)}>
          <Button type="button" variant="viewer" aria-label={copy.archive.zoomOut} aria-disabled={!viewer.canZoomOut} className="rounded-full px-0" onClick={viewer.zoomOut}>
            <Minus aria-hidden="true" className="size-6" />
          </Button>
          <Button type="button" variant="viewer" aria-label={copy.archive.zoomIn} aria-disabled={!viewer.canZoomIn} className="rounded-full px-0" onClick={viewer.zoomIn}>
            <Plus aria-hidden="true" className="size-6" />
          </Button>
        </div>
        <div className="viewer-row viewer-row-bottom viewer-shade min-h-0">
          <div className="mx-auto w-full max-w-reading">
            {byline ? <p className="wrap-anywhere px-grid-1 font-medium">{byline}</p> : null}
            {caption ? <ViewerCaption key={caption} caption={caption} pressable={shown} /> : null}
            <div className={cn("flex flex-wrap items-center justify-evenly", pressable)}>
              {actionRow}
              <Button type="button" variant="viewer" onClick={onDetails}>
                <Info aria-hidden="true" className="size-5" />
                {copy.photo.details}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
