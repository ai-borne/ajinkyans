"use client";

import { copy } from "@/content/copy";
import { APPLE_BY_HAND } from "@/content/contact";
import { Button } from "./ui/button";

const words = copy.settings.deleteAccount.apple;

// In the "Delete my account" sheet, for a member with Apple connected. What it does is in view-models/use-apple-off.ts.
export function AppleOffStep({ busy, message, onConfirm, onWithout }: { busy: boolean; message: string | null; onConfirm: () => void; onWithout: () => void }) {
  return (
    <div className="grid gap-grid-2">
      {message ? (
        <p role="alert" className="text-base text-error">
          {message}
        </p>
      ) : null}
      <p className="text-base text-text">{words.explain}</p>
      <Button type="button" className="w-full" disabled={busy} onClick={onConfirm}>
        {busy ? words.opening : words.confirm}
      </Button>
      <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={onWithout}>
        {words.unable}
      </Button>
    </div>
  );
}

/** For a member who can no longer use that Apple account: how to remove this site there by hand. */
export function AppleByHand() {
  return (
    <p className="text-base text-text">
      {words.byHand}{" "}
      <a className="text-action underline" href={APPLE_BY_HAND} target="_blank" rel="noreferrer">
        {words.byHandLink}
      </a>
    </p>
  );
}
