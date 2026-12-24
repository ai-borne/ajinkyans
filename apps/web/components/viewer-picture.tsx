import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { usePictureLayers } from "@/view-models/use-picture-layers";
import type { ViewerPhoto } from "@/view-models/viewer-photo";

// One photograph, whole, in layers: its thumbnail at once, the screen-size copy over it, and the full-size one over both when it is
// wanted. Each sharper copy shows only once all of it has come, so the picture sharpens and never empties.
export function ViewerPicture({ photo, near, wantsFullSize, still }: { photo: ViewerPhoto; near: boolean; wantsFullSize: boolean; still: boolean }) {
  const layers = usePictureLayers();
  const thumb = layers.usable(photo.thumb) ? photo.thumb : null;
  const display = layers.usable(photo.display) ? photo.display : null;
  const sharper = (src: string) => cn(fill, !layers.has(src) && "opacity-0", !still && "transition-opacity duration-200");
  if (!thumb && !display) return <p className="flex size-full items-center justify-center p-grid-4 text-base text-on-viewer-muted">{copy.photo.unavailable}</p>;
  return (
    <>
      {thumb ? <img src={thumb} alt={display ? "" : photo.alt} draggable={false} className={fill} {...layers.handlers(thumb)} /> : null}
      {display ? (
        <img src={display} alt={photo.alt} draggable={false} decoding="async" fetchPriority={near ? "low" : "high"} className={sharper(display)} {...layers.handlers(display)} />
      ) : null}
      {wantsFullSize && layers.usable(photo.fullSize) ? (
        <img src={photo.fullSize} alt="" draggable={false} decoding="async" className={sharper(photo.fullSize)} {...layers.handlers(photo.fullSize)} />
      ) : null}
    </>
  );
}

const fill = "absolute inset-0 size-full select-none object-contain";
