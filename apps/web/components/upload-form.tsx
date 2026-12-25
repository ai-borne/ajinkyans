import type { MouseEvent } from "react";
import Link from "next/link";
import { copy } from "@/content/copy";
import type { useUpload } from "@/view-models/use-upload";
import { strayDrop } from "@/view-models/use-drop-zone";
import { UploadDetails } from "./upload-details";
import { UploadFinished } from "./upload-finished";
import { UploadPicker } from "./upload-picker";
import { UploadProgressBar } from "./upload-progress-bar";
import { Button } from "./ui/button";

type Upload = ReturnType<typeof useUpload>;

const FORM_ID = "upload-form";

// What scrolls in the upload sheet. The upload itself lives in the member layout (view-models/use-upload-host.ts); this only draws it.
export function UploadForm({
  upload,
  batchYear,
  onSeeAdded,
}: {
  upload: Upload;
  batchYear: number | null;
  onSeeAdded: (event: MouseEvent) => void;
}) {
  return (
    <form id={FORM_ID} className="grid max-w-reading gap-grid-2" onSubmit={upload.onSubmit} {...strayDrop}>
      <div role="status">{upload.finished ? <UploadFinished finished={upload.finished} onShare={upload.onShare} onSee={onSeeAdded} /> : null}</div>
      <UploadPicker
        pickerKey={upload.picker}
        busy={upload.busy}
        previews={upload.previews}
        onFiles={upload.onFiles}
        onRemove={upload.onRemove}
      />
      <UploadDetails batchYear={batchYear} words={upload.words} />
      {upload.checkMissing ? <p className="text-base text-error">{copy.turnstile.missing}</p> : null}
      {upload.signInHref ? (
        <Button asChild variant="outline" className="w-full sm:w-fit">
          <Link href={upload.signInHref}>{copy.signIn}</Link>
        </Button>
      ) : null}
    </form>
  );
}

// What stays in view under it: how far the upload is, and the button.
export function UploadSendButton({ upload }: { upload: Upload }) {
  return (
    <div className="grid gap-grid-2">
      {upload.progress ? <UploadProgressBar {...upload.progress} /> : null}
      <Button form={FORM_ID} className="w-full sm:w-fit" disabled={!upload.submitEnabled} type="submit">
        {upload.submitLabel}
      </Button>
    </div>
  );
}
