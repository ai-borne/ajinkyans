import Link from "next/link";
import { Button } from "./ui/button";

export function ArchiveEmpty({ sentence, action, href }: { sentence: string; action: string; href: string }) {
  return (
    <div className="grid gap-4">
      <p className="text-lg leading-7 text-ink-900">{sentence}</p>
      <Button asChild className="min-h-11 w-full sm:w-fit">
        <Link href={href}>{action}</Link>
      </Button>
    </div>
  );
}
