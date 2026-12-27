import { toast } from "sonner";
import { copy } from "@/content/copy";
import { UPLOAD_NEWS_SHOWN_MS, uploadMessage } from "@/lib/upload-message";
import { cn } from "@/lib/utils";
import type { UploadNews } from "@/view-models/use-upload-host";
import { Button } from "./ui/button";

/** The message at the end of an upload, with the sheet closed: what happened, View, and Tell your batch where there is something to tell. */
export function tellUploadNews({ sentences, onView, onTell }: UploadNews): void {
  const ways = [
    { words: copy.upload.view, act: onView },
    { words: copy.share.button, act: onTell },
  ].flatMap(({ words, act }) => (act ? [{ words, act }] : []));
  // Beside two buttons, more than one sentence would stand in a narrow column.
  const under = sentences.length > 1 && ways.length > 1;
  const message = toast.success(sentences.join(" "), {
    ...uploadMessage(false),
    duration: UPLOAD_NEWS_SHOWN_MS,
    icon: null,
    action: ways.length === 0 ? undefined : (
      <span className={cn("ml-auto flex flex-wrap justify-end", under && "basis-full")}>
        {ways.map(({ words, act }) => (
          <Button
            key={words}
            type="button"
            variant="ghost"
            className="px-1.5 text-end font-semibold text-action focus-visible:ring-offset-0"
            onClick={() => {
              toast.dismiss(message);
              act();
            }}
          >
            {words}
          </Button>
        ))}
      </span>
    ),
  });
}
