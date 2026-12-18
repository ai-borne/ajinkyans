import { cn } from "@/lib/utils";

export function ArchiveCaption({ lines, className }: { lines: readonly string[]; className?: string }) {
  return (
    <span className={cn("mt-2 grid gap-1 text-small text-text", className)}>
      {lines.map((line, index) => (
        <span key={`${index}-${line}`} className="block">
          {line}
        </span>
      ))}
    </span>
  );
}
