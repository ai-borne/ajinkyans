import { copy } from "@/content/copy";
import { Button } from "./ui/button";

// Inside the Report sheet, once a report is sent: an offer to block the uploader, then a confirmation that says what
// a block does, then what happened. What blocking does is in view-models/use-block.ts; this only draws it.
export function BlockConfirm({
  name,
  confirming,
  busy,
  done,
  message,
  onAsk,
  onConfirm,
  onCancel,
}: {
  name: string;
  confirming: boolean;
  busy: boolean;
  done: boolean;
  message: string | null;
  onAsk: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (done) {
    return (
      <p role="status" className="text-base text-text">
        {message}
      </p>
    );
  }
  return (
    <div className="grid gap-grid-2 rounded-md border border-border-subtle bg-surface-sunken p-grid-2">
      {confirming ? (
        <>
          <p className="text-base text-text">{copy.block.explain}</p>
          <div className="flex flex-wrap gap-grid-2">
            <Button type="button" disabled={busy} onClick={onConfirm}>
              {busy ? copy.block.blocking : copy.block.confirm}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
              {copy.block.cancel}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-base text-text">{copy.block.offer(name)}</p>
          <Button type="button" variant="outline" className="w-full sm:w-fit" onClick={onAsk}>
            {copy.block.ask(name)}
          </Button>
        </>
      )}
      {message ? (
        <p role="alert" className="text-base text-action">
          {message}
        </p>
      ) : null}
    </div>
  );
}
