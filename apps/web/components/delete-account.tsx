"use client";

import { copy } from "@/content/copy";
import { DELETE_ACCOUNT_ACTION } from "@/lib/account-delete-request";
import { useDeleteAccount } from "@/view-models/use-delete-account";
import { DeleteAccountSheet } from "./delete-account-sheet";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

// Settings, Account: "Delete my account" and the sheet it opens. The member's own school number comes from the
// server's page, only to know when the typed one matches; the server checks it again before deleting anything.
export function DeleteAccount({ schoolNumber, siteKey }: { schoolNumber: string; siteKey: string }) {
  const account = useDeleteAccount({ schoolNumber });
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
        onDelete={() => void account.remove()}
      />
    </>
  );
}
