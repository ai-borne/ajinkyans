import type { MouseEvent } from "react";
import Link from "next/link";
import { copy } from "@/content/copy";
import type { useUploadHost } from "@/view-models/use-upload-host";
import { strayDrop } from "@/view-models/use-drop-zone";
import { UploadCheck } from "./upload-check";
import { UploadDetails } from "./upload-details";
import { UploadFinished } from "./upload-finished";
import { UploadPicker } from "./upload-picker";
import { UploadProgressBar } from "./upload-progress-bar";
import { Button } from "./ui/button";

type Upload = ReturnType<typeof useUploadHost>["upload"];

const FORM_ID = "upload-form";

// What scrolls in the upload sheet. The upload itself lives in the member layout (view-models/use-upload-host.ts); this only draws it.
export function UploadForm({
  upload,
  siteKey,
  batchYear,
  fullNote,
  onChoose,
  onSeeAdded,
}: {
  upload: Upload;
  siteKey: string;
  batchYear: number | null;
  fullNote: boolean;
  onChoose: () => void;
  onSeeAdded: (event: MouseEvent) => void;
}) {
  return (
    <form id={FORM_ID} className="grid max-w-reading gap-grid-2" onSubmit={upload.onSubmit} {...strayDrop}>
      {upload.check.needed ? <UploadCheck check={upload.check} siteKey={siteKey} /> : null}
      <div role="status">{upload.finished ? <UploadFinished finished={upload.finished} onShare={upload.onShare} onSee={onSeeAdded} /> : null}</div>
      <UploadPicker
        busy={upload.busy}
        previews={upload.previews}
        onChoose={onChoose}
        onFiles={upload.onFiles}
        onRemove={upload.onRemove}
        onCannotDraw={upload.onCannotDraw}
      />
      <UploadDetails batchYear={batchYear} words={upload.words} />
      {upload.signInHref ? (
        <Button asChild variant="outline" className="w-full sm:w-fit">
          <Link href={upload.signInHref}>{copy.signIn}</Link>
        </Button>
      ) : null}
      {/* The privacy page opens in a tab of its own: leaving this one would lose the photographs that were just chosen. */}
      <div className="flex flex-wrap items-center gap-x-grid-1 text-base text-text-muted">
        <p>{fullNote ? copy.upload.privacy : copy.upload.privacyShort}</p>
        <a href="/privacy" target="_blank" rel="noopener" className="touch-target text-accent">
          {copy.upload.privacyLink}
        </a>
      </div>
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
