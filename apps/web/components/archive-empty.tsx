import Link from "next/link";
import { Button } from "./ui/button";

type Way = { action?: null; href?: never; onAction?: never } | { action: string; href: string; onAction?: never } | { action: string; onAction: () => void; href?: never };

// A list with nothing to show, and the way on from there: a link that adds the first photograph, a button that clears the filters
// that matched nothing, or neither.
export function ArchiveEmpty({ sentence, action, href, onAction }: { sentence: string } & Way) {
  const look = "w-full sm:w-fit";
  return (
    <div className="grid gap-grid-2">
      <p className="text-lg text-text">{sentence}</p>
      {action && href ? (
        <Button asChild className={look}>
          <Link href={href}>{action}</Link>
        </Button>
      ) : null}
      {action && onAction ? (
        <Button type="button" className={look} onClick={onAction}>
          {action}
        </Button>
      ) : null}
    </div>
  );
}
