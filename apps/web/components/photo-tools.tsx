import { GalleryVertical, Grid3x3, Share2, SlidersHorizontal } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import type { PhotoTool } from "@/view-models/use-photo-tools";
import { headerControl } from "./header-control";

const icons = { grid: Grid3x3, single: GalleryVertical, filter: SlidersHorizontal, share: Share2 } as const satisfies Record<PhotoTool["id"], unknown>;

// The photographs' own buttons, in the top bar: icons, with a word beside each on a laptop. The button that changes the layout stays
// the same one as its icon changes, so the focus stays on it.
export function PhotoTools({ tools }: { tools: PhotoTool[] }) {
  if (tools.length === 0) return null;
  return (
    <div role="group" aria-label={copy.archive.tools} className="flex flex-wrap items-center justify-end">
      {tools.map(({ id, name, word, on, onPress }) => {
        const Icon = icons[id];
        return (
          <button key={id === "grid" || id === "single" ? "layout" : id} type="button" aria-label={name} disabled={!onPress} onClick={onPress} className={cn(headerControl, "gap-grid-1 text-text xl:px-3")}>
            <span className="relative">
              <Icon aria-hidden="true" className="size-6" />
              {on ? <span data-filter-dot="" className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-surface bg-badge" /> : null}
            </span>
            <span className="text-base max-xl:hidden">{word}</span>
          </button>
        );
      })}
    </div>
  );
}
