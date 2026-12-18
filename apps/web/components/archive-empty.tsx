import Link from "next/link";
import { Button } from "./ui/button";

// The archive with nothing to show. With an action it invites the visitor to add the first photograph; without one
// it only says that this filter matches nothing.
export function ArchiveEmpty({ sentence, action, href }: { sentence: string; action?: string; href?: string }) {
  return (
    <div className="grid gap-grid-2">
      <p className="text-lg text-text">{sentence}</p>
      {action && href ? (
        <Button asChild className="w-full sm:w-fit">
          <Link href={href}>{action}</Link>
        </Button>
      ) : null}
    </div>
  );
}
