"use client";

import { useUpload } from "@/view-models/use-upload";
import { strayDrop } from "@/view-models/use-drop-zone";
import { TurnstileField } from "./turnstile-field";
import { UploadDetails } from "./upload-details";
import { UploadFinished } from "./upload-finished";
import { UploadPicker } from "./upload-picker";
import { UploadProgressBar } from "./upload-progress-bar";
import { Button } from "./ui/button";

export function UploadForm({
  siteKey,
  batchYear,
  captainReview,
}: {
  siteKey: string;
  batchYear: number | null;
  // Whether captains may release held photographs. It decides who the finished state says will approve them.
  captainReview: boolean;
}) {
  const upload = useUpload(siteKey, captainReview);
  return (
    <form className="grid max-w-xl gap-grid-2" onSubmit={upload.onSubmit} {...strayDrop}>
      <div role="status">{upload.finished ? <UploadFinished finished={upload.finished} onShare={upload.onShare} /> : null}</div>
      <UploadPicker
        pickerKey={upload.picker}
        busy={upload.busy}
        previews={upload.previews}
        onFiles={upload.onFiles}
        onRemove={upload.onRemove}
      />
      <UploadDetails batchYear={batchYear} />
      {upload.progress ? <UploadProgressBar {...upload.progress} /> : null}
      {upload.turnstileSlots.map((slot, index) => (
        <TurnstileField
          key={index}
          siteKey={siteKey}
          action="upload"
          execution="execute"
          appearance={slot.appearance}
          onToken={slot.onToken}
          onReady={slot.onReady}
        />
      ))}
      <Button className="w-full sm:w-fit" disabled={!upload.submitEnabled} type="submit">
        {upload.submitLabel}
      </Button>
    </form>
  );
}
