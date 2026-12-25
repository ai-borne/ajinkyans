"use client";

import { useEffect, type ReactNode } from "react";
import { copy } from "@/content/copy";
import { useUploadHost } from "@/view-models/use-upload-host";
import { Sheet } from "./ui/sheet";
import { TurnstileField } from "./turnstile-field";
import { UploadDoorContext, useUploadDoor } from "./upload-door";
import { UploadForm, UploadSendButton } from "./upload-form";
import { tellUploadNews } from "./upload-news";

/**
 * Stands around every member page, so an upload goes on while the member looks at others. It draws the sheet, and the bot checks beside
 * it: they have to outlive the sheet, and Cloudflare may have something to ask when that is closed. They sit above the tab bar and
 * the Add button, and there is nothing to see there otherwise.
 */
export function UploadHost({ siteKey, children }: { siteKey: string; children: ReactNode }) {
  const { upload, sheet, door, ...form } = useUploadHost(siteKey, tellUploadNews);
  return (
    <UploadDoorContext.Provider value={door}>
      {children}
      <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={copy.upload.title} footer={<UploadSendButton upload={upload} />}>
        <UploadForm upload={upload} {...form} />
      </Sheet>
      {upload.botCheck && siteKey ? (
        <div className="pointer-events-none fixed left-0 fab-offset z-50 grid justify-center pb-fab *:pointer-events-auto">
          {upload.turnstileSlots.map((slot, index) => (
            <TurnstileField
              key={index}
              siteKey={siteKey}
              action="upload"
              execution="execute"
              appearance="interaction-only"
              onToken={slot.onToken}
              onReady={slot.onReady}
              onAsking={sheet.close}
              keepTrying
            />
          ))}
        </div>
      ) : null}
    </UploadDoorContext.Provider>
  );
}

/** Draws nothing. It stands in the member frame, which knows the member, and says whose the uploads are. */
export function UploadsOf({ memberId, passoutYear }: { memberId: string | null; passoutYear: number | null }) {
  const { belongsTo } = useUploadDoor();
  useEffect(() => belongsTo(memberId, passoutYear), [belongsTo, memberId, passoutYear]);
  return null;
}
