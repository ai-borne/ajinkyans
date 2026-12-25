import { copy } from "@/content/copy";

export type UploadProgressView = {
  percent: number;
  // "2 of 5 photographs added", and the same with the percentage in front for screen readers.
  text: string;
  valueText: string;
  // Why nothing is moving, when the line is gone or a photograph waits to be tried again.
  note: string | null;
  // Whether the member may close the sheet, or the app, while it goes on.
  hint: string | null;
  failedText: string | null;
};

// One bar for the whole batch. The words under it change once per photograph, so a screen reader is not told every percent.
export function UploadProgressBar({ percent, text, valueText, note, hint, failedText }: UploadProgressView) {
  return (
    <div className="grid gap-grid-1">
      <div
        role="progressbar"
        aria-label={copy.upload.progressName}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={valueText}
        className="h-3 overflow-hidden rounded-full border border-border bg-progress-track"
      >
        <div
          className="h-full bg-progress-fill transition-[width] motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div role="status" className="grid gap-grid-1 text-base text-text">
        <p>{text}</p>
        {note ? <p>{note}</p> : null}
      </div>
      {hint ? <p className="text-base text-text-muted">{hint}</p> : null}
      {failedText ? <p className="text-base text-progress-failed">{failedText}</p> : null}
    </div>
  );
}
