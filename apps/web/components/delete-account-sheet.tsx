"use client";

import type { ReactNode, RefObject } from "react";
import { copy } from "@/content/copy";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Sheet } from "./ui/sheet";

const words = copy.settings.deleteAccount;

// The "Delete my account" sheet: a warning, what will go (photographs first), the school number to type, Turnstile,
// the one button, which stays off until the view-model allows it, and how many photographs are left while it deletes.
// The last admin is told why they cannot. What any of it does is in view-models/use-delete-account.ts; this only draws it.
export function DeleteAccountSheet({
  open,
  onClose,
  dialogRef,
  loading,
  failed,
  lines,
  unsent,
  lastAdmin,
  typed,
  onTyped,
  turnstile,
  canDelete,
  busy,
  progress,
  message,
  first = null,
  note = null,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  dialogRef: RefObject<HTMLElement | null>;
  loading: boolean;
  failed: boolean;
  lines: readonly string[];
  // The photographs that are not sent yet, or null when there are none.
  unsent: string | null;
  lastAdmin: boolean;
  typed: string;
  onTyped: (text: string) => void;
  turnstile: ReactNode;
  canDelete: boolean;
  busy: boolean;
  progress: string | null;
  message: string | null;
  // What the member has to do before the rest is shown, and words above what will go.
  first?: ReactNode;
  note?: ReactNode;
  onDelete: () => void;
}) {
  let body: ReactNode;
  if (loading) body = <p role="status" className="text-base text-text">{words.loading}</p>;
  else if (failed) body = <p role="alert" className="text-base text-error">{words.loadFailed}</p>;
  else if (lastAdmin) body = <p className="text-base text-text">{words.lastAdmin}</p>;
  else if (first) body = first;
  else {
    body = (
      <form
        className="grid gap-grid-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (canDelete) onDelete();
        }}
      >
        {note}
        <p className="text-base text-error">{words.warning}</p>
        <ul aria-label={words.listLabel} className="grid list-disc gap-grid-1 pl-grid-3 text-base text-text">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {unsent ? <p className="text-base text-text">{unsent}</p> : null}
        <label className="grid gap-grid-1 text-base text-text">
          {words.confirmLabel}
          <Input value={typed} inputMode="numeric" autoComplete="off" onChange={(event) => onTyped(event.target.value)} />
        </label>
        {turnstile}
        {progress ? (
          <p role="status" className="text-base text-text">
            {progress}
          </p>
        ) : null}
        {message ? (
          <p role="alert" className="text-base text-error">
            {message}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={!canDelete || busy}>
          {busy ? words.deleting : words.confirm}
        </Button>
      </form>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} dialogRef={dialogRef} title={words.title}>
      {body}
      <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={onClose}>
        {words.cancel}
      </Button>
    </Sheet>
  );
}
