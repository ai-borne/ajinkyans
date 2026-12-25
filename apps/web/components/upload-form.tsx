"use client";

import Link from "next/link";
import { copy } from "@/content/copy";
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
}: {
  siteKey: string;
  batchYear: number | null;
}) {
  const upload = useUpload(siteKey);
  return (
    <form className="grid max-w-reading gap-grid-2" onSubmit={upload.onSubmit} {...strayDrop}>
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
      {/* The bot checks run when the photographs are sent. Until Cloudflare has something to ask, there is nothing to see. */}
      <div>
        {upload.turnstileSlots.map((slot, index) => (
          <TurnstileField
            key={index}
            siteKey={siteKey}
            action="upload"
            execution="execute"
            appearance="interaction-only"
            onToken={slot.onToken}
            onReady={slot.onReady}
          />
        ))}
      </div>
      {upload.signInHref ? (
        <Button asChild variant="outline" className="w-full sm:w-fit">
          <Link href={upload.signInHref}>{copy.signIn}</Link>
        </Button>
      ) : null}
      <Button className="w-full sm:w-fit" disabled={!upload.submitEnabled} type="submit">
        {upload.submitLabel}
      </Button>
    </form>
  );
}
