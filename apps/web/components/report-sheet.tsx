"use client";

import { useId, type ReactNode, type RefObject } from "react";
import type { ReportReason } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";
import { Textarea } from "./ui/textarea";

const choice =
  "flex min-h-11 cursor-pointer items-center rounded-md border border-border bg-surface-raised px-grid-2 text-base text-text has-[:checked]:border-action has-[:checked]:bg-action has-[:checked]:font-medium has-[:checked]:text-on-action has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface";

// The Report sheet, on the one bottom sheet: a reason (one of the database's), an optional note, Send. Once sent it
// thanks the member and shows what it is handed after (the offer to block the uploader), then Done. What any of it
// does is in view-models/use-report.ts and use-block.ts; this only draws it.
export function ReportSheet({
  open,
  onClose,
  dialogRef,
  reasons,
  reason,
  onReason,
  note,
  onNote,
  noteMax,
  noteHint,
  busy,
  canSend,
  sent,
  message,
  onSend,
  after,
}: {
  open: boolean;
  onClose: () => void;
  dialogRef: RefObject<HTMLElement | null>;
  reasons: readonly { value: ReportReason; label: string }[];
  reason: ReportReason | null;
  onReason: (value: ReportReason) => void;
  note: string;
  onNote: (text: string) => void;
  noteMax: number;
  noteHint: string;
  busy: boolean;
  canSend: boolean;
  sent: boolean;
  message: string | null;
  onSend: () => void;
  after?: ReactNode;
}) {
  const ids = useId();
  return (
    <Sheet open={open} onClose={onClose} dialogRef={dialogRef} title={copy.report.title}>
      {sent ? (
        <div className="grid gap-grid-2">
          <p role="status" className="text-base text-text">
            {copy.report.thanks}
          </p>
          {after}
          <Button type="button" variant="outline" className="w-full" onClick={onClose}>
            {copy.report.done}
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-grid-2"
          onSubmit={(event) => {
            event.preventDefault();
            onSend();
          }}
        >
          <fieldset className="grid gap-grid-1">
            <legend className="mb-grid-1 text-base text-text">{copy.report.reasonLegend}</legend>
            {reasons.map((option) => (
              <label key={option.value} className={choice}>
                <input
                  type="radio"
                  name={`${ids}-reason`}
                  value={option.value}
                  checked={reason === option.value}
                  onChange={() => onReason(option.value)}
                  className="sr-only"
                />
                {option.label}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-grid-1 text-base text-text">
            {copy.report.noteLabel}
            <Textarea
              value={note}
              maxLength={noteMax}
              aria-describedby={`${ids}-hint`}
              onChange={(event) => onNote(event.target.value)}
            />
          </label>
          <p id={`${ids}-hint`} className="text-small text-text-muted">
            {noteHint}
          </p>
          {message ? (
            <p role="alert" className="text-base text-action">
              {message}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={!canSend || busy}>
            {busy ? copy.report.sending : copy.report.send}
          </Button>
        </form>
      )}
    </Sheet>
  );
}
