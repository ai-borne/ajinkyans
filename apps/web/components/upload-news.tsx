import { toast } from "sonner";
import { copy } from "@/content/copy";
import { UPLOAD_NEWS_SHOWN_MS, uploadMessagePlace } from "@/lib/upload-message";
import type { UploadNews } from "@/view-models/use-upload-host";
import { Button } from "./ui/button";

/** The message at the end of an upload, with the sheet closed: what happened, View, and Tell your batch where there is something to tell. */
export function tellUploadNews({ sentences, onView, onTell }: UploadNews): void {
  const ways = [
    { words: copy.upload.view, act: onView },
    { words: copy.share.button, act: onTell },
  ];
  const message = toast.success(sentences.join(" "), {
    duration: UPLOAD_NEWS_SHOWN_MS,
    ...uploadMessagePlace(false),
    description: (
      <span className="flex flex-wrap gap-grid-1 pt-grid-1">
        {ways.map(({ words, act }) =>
          act ? (
            <Button
              key={words}
              type="button"
              variant="outline"
              onClick={() => {
                toast.dismiss(message);
                act();
              }}
            >
              {words}
            </Button>
          ) : null,
        )}
      </span>
    ),
  });
}
