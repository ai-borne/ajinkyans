"use client";

import { copy } from "@/content/copy";
import { useUpload } from "@/view-models/use-upload";
import { TurnstileField } from "./turnstile-field";
import { UploadDetails } from "./upload-details";
import { UploadPicker } from "./upload-picker";
import { Button } from "./ui/button";

export function UploadForm({ siteKey, batchYear }: { siteKey: string; batchYear: number | null }) {
  const upload = useUpload(siteKey);
  return (
    <form
      className="grid max-w-xl gap-4"
      onSubmit={upload.onSubmit}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        upload.onFiles(event.dataTransfer.files);
      }}
    >
      <UploadPicker
        pickerKey={upload.picker}
        busy={upload.busy}
        previews={upload.previews}
        onFiles={upload.onFiles}
        onRemove={upload.onRemove}
      />
      <UploadDetails batchYear={batchYear} />
      {upload.progress ? <p className="text-base text-ink-900">{upload.progress}</p> : null}
      <TurnstileField
        siteKey={siteKey}
        action="upload"
        execution="execute"
        onToken={upload.onToken}
        onReady={upload.onReady}
      />
      <Button className="min-h-11 w-full sm:w-fit" disabled={!upload.submitEnabled} type="submit">
        {upload.busy ? copy.upload.busy : copy.upload.submit}
      </Button>
    </form>
  );
}
