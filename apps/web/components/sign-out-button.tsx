"use client";

import { SIGN_OUT_PATH } from "@ajinkyans/core/sign-out";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useSignOut } from "@/view-models/use-sign-out";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

// Signing out is a POST to the auth route, never a link, so a page or an image elsewhere cannot sign anyone out. It is a plain
// form, so it works before the script does; the page it leads to then wipes what is kept on the device.
export function SignOutButton({ label, className }: { label: string; className?: string }) {
  const { form, onSubmit, signingOut, unanswered, sheet, count, onRemove } = useSignOut();
  const notice = unanswered ? (
    <p role="alert" className="basis-full text-base text-error">
      {copy.signOutUnanswered}
    </p>
  ) : null;
  return (
    <>
      <form ref={form} action={SIGN_OUT_PATH} method="post" onSubmit={onSubmit}>
        <button className={cn("touch-target text-base text-action", className)} type="submit">
          {signingOut ? copy.signingOut : label}
        </button>
      </form>
      {sheet.open ? null : notice}
      <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={copy.leaving.title}>
        <p role="status" className="text-base text-text">
          {copy.status.notSent(count)}
        </p>
        <p className="text-base text-text">{copy.leaving.explain}</p>
        <Button type="button" className="w-full" onClick={sheet.close}>
          {copy.leaving.wait}
        </Button>
        <Button type="button" variant="outline" className="w-full text-error" onClick={onRemove}>
          {signingOut ? copy.signingOut : copy.leaving.remove}
        </Button>
        {notice}
      </Sheet>
    </>
  );
}
