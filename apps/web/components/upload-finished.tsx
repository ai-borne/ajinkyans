import { useId, type MouseEvent } from "react";
import Link from "next/link";
import { copy } from "@/content/copy";
import { Button } from "./ui/button";

export type UploadFinishedView = {
  sentences: string[];
  path: string | null;
  linkLabel: string | null;
  // True only when a photograph passed the photo check. A held photograph is never announced to the batch.
  canShare: boolean;
};

export function UploadFinished({ finished, onShare, onSee }: { finished: UploadFinishedView; onShare: () => void; onSee: (event: MouseEvent) => void }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="grid gap-grid-2 rounded-md border border-border-subtle bg-surface-raised p-grid-3">
      <h2 id={titleId} className="text-xl text-text">
        {copy.upload.finishedTitle}
      </h2>
      {finished.sentences.map((sentence, index) => (
        <p key={index} className="text-base text-text">
          {sentence}
        </p>
      ))}
      {finished.canShare ? (
        <div className="grid gap-grid-1">
          <p className="text-base text-text-muted">{copy.share.prompt}</p>
          <Button type="button" className="w-full sm:w-fit" onClick={onShare}>
            {copy.share.button}
          </Button>
        </div>
      ) : null}
      {finished.path && finished.linkLabel ? (
        <Button asChild variant="outline" className="w-full sm:w-fit">
          <Link href={finished.path} onClick={onSee}>{finished.linkLabel}</Link>
        </Button>
      ) : null}
    </section>
  );
}
