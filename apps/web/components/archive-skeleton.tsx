import { copy } from "@/content/copy";

const soft = "bg-surface-sunken motion-safe:animate-pulse";

// Soft shapes in the place of the photographs while they load: squares on the photographs' own grid, or whole photographs with
// a line of words, whichever way the member has them laid out. They are only a hint of where photographs will be: a screen
// reader hears the one sentence. They are part of an outline, which must show at once after a tap, so they need no script of
// their own: the style itself shows the chosen layout (photo-layout-provider.tsx says which) and holds them still for a visitor
// who asks for less movement. They are never lower than the "Load more" button they take the place of, not even while Safari is
// still measuring them, so a member at the end is not pulled back up; and the browser never holds them still in place of the photographs.
export function ArchiveSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role="status" className="min-h-touch [overflow-anchor:none]">
      <p className="sr-only">{copy.archive.loading}</p>
      <div aria-hidden="true">
        <div className="photo-grid-room bleed-x in-data-[photo-layout=single]:hidden">
          <div className="photo-grid">
            {Array.from({ length: count }, (_, index) => (
              <div key={index} data-skeleton-tile className={`aspect-square ${soft}`} />
            ))}
          </div>
        </div>
        <div className="photo-column hidden in-data-[photo-layout=single]:grid">
          {[0, 1].map((index) => (
            <div key={index} data-skeleton-card className="grid gap-grid-1">
              <div className="bleed-x">
                <div className={`aspect-4/3 ${soft}`} />
              </div>
              <div className={`h-6 w-3/5 rounded-md ${soft}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
