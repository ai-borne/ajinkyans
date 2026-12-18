export function ArchiveCaption({ lines }: { lines: readonly string[] }) {
  return (
    <span className="mt-2 grid gap-1 text-small text-ink-900">
      {lines.map((line, index) => (
        <span key={`${index}-${line}`} className="block">
          {line}
        </span>
      ))}
    </span>
  );
}
