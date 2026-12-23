import { copy } from "@/content/copy";

// Soft squares in the place of the photographs while they load, set on the photographs' own grid. They are only a hint of
// where photographs will be: a screen reader hears the one sentence. They are part of an outline, which must show at once
// after a tap, so they need no script of their own: the style itself holds them still for a visitor who asks for less movement.
export function ArchiveSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role="status">
      <p className="sr-only">{copy.archive.loading}</p>
      <div aria-hidden="true" className="photo-grid-room bleed-x">
        <div className="photo-grid">
          {Array.from({ length: count }, (_, index) => (
            <div key={index} data-skeleton-tile className="aspect-square bg-surface-sunken motion-safe:animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
