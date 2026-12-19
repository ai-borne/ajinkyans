import { copy } from "@/content/copy";
import { Input } from "./ui/input";

// What happened after sharing or replacing a link, read out as it changes, and the link itself when the browser would
// not copy it, so it can be copied by hand. The status line is always there, so a screen reader hears each new message.
export function ShareStatus({ message, fallbackUrl }: { message: string | null; fallbackUrl: string | null }) {
  return (
    <div className="grid gap-grid-1">
      <p role="status" className="text-base text-text">
        {message}
      </p>
      {fallbackUrl ? <Input readOnly value={fallbackUrl} aria-label={copy.share.linkLabel} onFocus={(event) => event.currentTarget.select()} /> : null}
    </div>
  );
}
