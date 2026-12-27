import { Check, Clock, LoaderCircle, Plus, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { copy } from "@/content/copy";
import type { UploadPreview } from "./upload-picker";
import { UploadPreviewPicture } from "./upload-preview";

const place = "relative size-thumb";
const round = "inline-flex size-7 items-center justify-center rounded-full bg-surface-raised text-text";

const SIGNS: Partial<Record<UploadPreview["status"], { icon: LucideIcon; className?: string }>> = {
  uploading: { icon: LoaderCircle, className: "motion-safe:animate-spin" },
  done: { icon: Check },
  error: { icon: TriangleAlert, className: "text-progress-failed" },
};

const HELD = { icon: Clock, className: "" };

function Sign({ status, held }: Pick<UploadPreview, "status" | "held">) {
  const sign = held ? HELD : SIGNS[status];
  if (!sign) return null;
  return (
    <span aria-hidden="true" className={`absolute bottom-1 left-1 ${round}`}>
      <sign.icon className={`size-4 ${sign.className ?? ""}`} />
    </span>
  );
}

// The chosen photographs, small and in one row, each with a way to take it out, and a + at the end while the post holds more. How each
// one is doing is a sign on it, and words for a screen reader; what is wrong with one is said in full under the row.
export function UploadPhotoRow({
  previews,
  onMore,
  onRemove,
  onCannotDraw,
}: {
  previews: UploadPreview[];
  onMore: (() => void) | null;
  onRemove: (id: string) => void;
  onCannotDraw: (id: string) => void;
}) {
  return (
    <>
      <ul className="photo-row">
        {previews.map(({ id, previewUrl, copyUrl, status, note, held, canRemove }, index) => (
          <li key={id} className={place}>
            <UploadPreviewPicture url={previewUrl} copyUrl={copyUrl} failed={status === "error"} onCannotDraw={() => onCannotDraw(id)} />
            <Sign status={status} held={held} />
            {status === "done" ? <span className="sr-only">{copy.upload.added}</span> : null}
            {note ? <span className="sr-only">{note}</span> : null}
            <button
              type="button"
              disabled={!canRemove}
              aria-label={copy.upload.removePhoto(index + 1)}
              onClick={() => onRemove(id)}
              className="touch-target absolute top-0 right-0 justify-end rounded-md p-1 pb-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus disabled:invisible"
            >
              <span className={round}>
                <X className="size-4" aria-hidden="true" />
              </span>
            </button>
          </li>
        ))}
        {onMore ? (
          <li className={place}>
            <button
              type="button"
              aria-label={copy.upload.pickMore}
              onClick={onMore}
              className="inline-flex size-full items-center justify-center rounded-md border border-dashed border-border text-text focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Plus className="size-6" aria-hidden="true" />
            </button>
          </li>
        ) : null}
      </ul>
      {previews.map(({ id, status, error }, index) =>
        status === "error" ? (
          <p key={id} className="text-base text-progress-failed">
            {copy.upload.problem(index + 1, error ?? copy.upload.rowFailed)}
          </p>
        ) : null,
      )}
    </>
  );
}
