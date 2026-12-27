"use client";

import { copy } from "@/content/copy";
import { DELETE_ACCOUNT_ACTION } from "@/lib/account-delete-request";
import type { AccountReturn } from "@/lib/account-return";
import { useDeleteAccount } from "@/view-models/use-delete-account";
import { AppleByHand, AppleOffStep } from "./apple-off-step";
import { DeleteAccountSheet } from "./delete-account-sheet";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

type Props = { schoolNumber: string; siteKey: string; apple?: boolean; back?: AccountReturn | null };

// Settings, Account: "Delete my account" and the sheet it opens. The member's own school number comes from the
// server's page, only to know when the typed one matches; the server checks it again before deleting anything.
export function DeleteAccount({ schoolNumber, siteKey, apple = false, back = null }: Props) {
  const account = useDeleteAccount({ schoolNumber, apple, back });
  const { step, busy: opening, message: appleSays, confirm, without } = account.apple;
  return (
    <>
      <Button type="button" variant="outline" className="w-full text-error sm:w-fit" onClick={account.sheet.show}>
        {copy.settings.deleteAccount.open}
      </Button>
      <DeleteAccountSheet
        open={account.sheet.open}
        onClose={account.sheet.close}
        dialogRef={account.sheet.dialogRef}
        loading={account.preview.loading}
        failed={account.preview.failed}
        lines={account.preview.lines}
        unsent={account.unsent}
        lastAdmin={account.preview.lastAdmin}
        typed={account.typed}
        onTyped={account.setTyped}
        turnstile={<TurnstileField siteKey={siteKey} action={DELETE_ACCOUNT_ACTION} onToken={account.onToken} onReady={account.onReady} />}
        canDelete={account.canDelete}
        busy={account.busy}
        progress={account.progress}
        message={account.message}
        first={step === "toDo" ? <AppleOffStep busy={opening} message={appleSays} onConfirm={() => void confirm()} onWithout={without} /> : null}
        note={step === "without" ? <AppleByHand /> : step === "done" && appleSays ? <p role="status" className="text-base text-text">{appleSays}</p> : null}
        onDelete={() => void account.remove()}
      />
    </>
  );
}
