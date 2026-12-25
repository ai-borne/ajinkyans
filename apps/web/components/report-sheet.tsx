"use client";

import { useId, type ReactNode, type RefObject } from "react";
import type { ReportReason } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { Button } from "./ui/button";
import { Choice } from "./ui/choice";
import { Sheet } from "./ui/sheet";
import { TakenOver } from "./ui/taken-over";
import { Textarea } from "./ui/textarea";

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
          <TakenOver role="status">{copy.report.thanks}</TakenOver>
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
              <Choice key={option.value} name={`${ids}-reason`} value={option.value} checked={reason === option.value} onChoose={() => onReason(option.value)}>
                {option.label}
              </Choice>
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
