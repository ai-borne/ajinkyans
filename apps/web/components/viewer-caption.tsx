import { cn } from "@/lib/utils";
import { useClamped } from "@/view-models/use-clamped";

// The caption under the photograph: two lines of it, and all of it once tapped, scrolling in its own space if it is very long.
export function ViewerCaption({ caption, pressable }: { caption: string; pressable: boolean }) {
  const { ref, clamped, open, toggle } = useClamped();
  const text = (
    <span ref={ref} className={cn("wrap-anywhere", open ? "block" : "line-clamp-2")}>
      {caption}
    </span>
  );
  if (!clamped) return <p className="px-grid-1">{text}</p>;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={toggle}
      className={cn(
        "touch-target w-full rounded-md px-grid-1 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-viewer-focus focus-visible:ring-inset",
        pressable && "pointer-events-auto",
        open && "max-h-[40svh] items-start overflow-y-auto",
      )}
    >
      {text}
    </button>
  );
}
