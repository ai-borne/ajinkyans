import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Props = HTMLAttributes<HTMLHeadingElement> & {
  /** For a title that is not the page's own: in Settings, on a wide screen, two stand side by side. */
  as?: "h2" | "p";
};

// A page's one title. Its size changes with the screen's width in app/globals.css, for every page at once.
export function PageTitle({ as: Other, className, ...props }: Props) {
  const look = cn("type-heading text-title text-heading", className);
  return Other ? <Other className={look} {...props} /> : <h1 className={look} {...props} />;
}
