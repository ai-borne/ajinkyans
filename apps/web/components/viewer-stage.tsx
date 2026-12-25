import type { PostEdges } from "@/view-models/post-photos";
import type { Viewer } from "@/view-models/use-viewer";
import type { ViewerPhoto } from "@/view-models/viewer-photo";
import { cn } from "@/lib/utils";
import { ViewerPicture } from "./viewer-picture";

const ROOM = "var(--spacing-viewer-gap)";
const ROOM_BETWEEN_POSTS = "var(--spacing-viewer-post-gap)";
const NOT_ZOOMED = { scale: 1, offset: { x: 0, y: 0 } };

// The photographs, side by side: the open one and a neighbour ready on each side. A finger carries the whole strip, and letting go
// moves it on or back. There is more room where another post begins, which stops nobody. Each photograph keeps its own element as it moves, so it slides on from where the finger left it.
export function ViewerStage({
  viewer,
  photo,
  previous,
  next,
  edges,
  still,
}: {
  viewer: Pick<Viewer, "stageRef" | "handlers" | "drag" | "held" | "zoom" | "wantsFullSize">;
  photo: ViewerPhoto;
  previous: ViewerPhoto | null;
  next: ViewerPhoto | null;
  edges: PostEdges;
  // No sliding, for someone who has asked for less motion.
  still: boolean;
}) {
  const { stageRef, handlers, drag, held } = viewer;
  const moving = !held && !still && "transition-transform duration-200 ease-out";
  const strip = [
    { at: previous, place: -1, room: edges.previous ? ROOM_BETWEEN_POSTS : ROOM },
    { at: photo, place: 0, room: ROOM },
    { at: next, place: 1, room: edges.next ? ROOM_BETWEEN_POSTS : ROOM },
  ];
  return (
    <div ref={stageRef} data-viewer-stage="" className="absolute inset-0 touch-none overflow-hidden" {...handlers}>
      {strip.map(({ at, place, room }) => {
        if (!at) return null;
        const { scale, offset } = place === 0 ? viewer.zoom : NOT_ZOOMED;
        return (
          <div
            key={at.id}
            data-viewer-photo=""
            aria-hidden={place !== 0 || undefined}
            style={{ transform: `translateX(calc((100% + ${room}) * ${place} + ${drag}px))` }}
            className={cn("absolute inset-0", moving)}
          >
            <div style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})` }} className={cn("absolute inset-0", moving)}>
              <ViewerPicture photo={at} near={place !== 0} wantsFullSize={place === 0 && viewer.wantsFullSize} still={still} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
