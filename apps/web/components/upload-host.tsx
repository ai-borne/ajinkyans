"use client";

import { useEffect, type ReactNode } from "react";
import { copy } from "@/content/copy";
import { useUploadHost } from "@/view-models/use-upload-host";
import { Sheet } from "./ui/sheet";
import { UploadDoorContext, useUploadDoor } from "./upload-door";
import { UploadForm, UploadSendButton } from "./upload-form";
import { tellUploadNews } from "./upload-news";

/**
 * Stands around every member page, so an upload goes on while the member looks at others. Nothing of it
 * is over the pages but the sheet, which the member opens.
 */
export function UploadHost({ siteKey, children }: { siteKey: string; children: ReactNode }) {
  const { upload, sheet, door, ...form } = useUploadHost(tellUploadNews);
  return (
    <UploadDoorContext.Provider value={door}>
      {children}
      <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={copy.upload.title} footer={<UploadSendButton upload={upload} />}>
        <UploadForm upload={upload} siteKey={siteKey} {...form} />
      </Sheet>
    </UploadDoorContext.Provider>
  );
}

/** Draws nothing. It stands in the member frame, which knows the member, and says whose the uploads are. */
export function UploadsOf({ memberId, passoutYear }: { memberId: string | null; passoutYear: number | null }) {
  const { belongsTo } = useUploadDoor();
  useEffect(() => belongsTo(memberId, passoutYear), [belongsTo, memberId, passoutYear]);
  return null;
}
