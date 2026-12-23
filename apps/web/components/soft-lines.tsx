import { cn } from "@/lib/utils";

const WIDTHS = ["w-1/2", "w-full", "w-full", "w-3/4"] as const;
const BAR = "rounded-md bg-surface-sunken motion-safe:animate-pulse";

// Soft bars in the place of text, or one soft box in the place of a photograph, while a screen loads. A screen reader
// hears the one sentence. It is part of an outline, which must show at once after a tap, so it needs no script of its own:
// the style itself holds the bars still for a visitor who asks for less movement.
export function SoftLines({ words, shape = "lines" }: { words: string; shape?: "lines" | "photograph" }) {
  return (
    <div role="status">
      <p className="sr-only">{words}</p>
      <div aria-hidden="true" className="grid gap-grid-2">
        {shape === "photograph" ? <div data-skeleton-line="" className={cn("aspect-[4/3] w-full", BAR)} /> : null}
        {WIDTHS.map((width, index) => (
          <div key={index} data-skeleton-line="" className={cn("h-grid-3", width, BAR)} />
        ))}
      </div>
    </div>
  );
}
