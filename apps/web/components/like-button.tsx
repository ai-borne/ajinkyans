import { Heart } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { actionVariant, type ActionTone } from "./action-tone";
import { Button } from "./ui/button";

// The heart and its count. aria-pressed says whether the member has liked. The count is a number only: who liked is never
// shown here. In the list of whole photographs ("card") and in the viewer the number stands beside the heart inside the button,
// with no box round them, and the button's name says it; on the photograph's own page the name is "Like" and the count stands after.
export function LikeButton({
  liked,
  count,
  tone = "page",
  onToggle,
}: {
  liked: boolean;
  count: number | null;
  tone?: ActionTone;
  onToggle: () => void;
}) {
  const viewer = tone === "viewer";
  const joined = tone !== "page";
  const button = (
    <Button type="button" variant={actionVariant[tone]} aria-pressed={liked} aria-label={joined ? (count == null ? copy.likes.like : copy.likes.likeWithCount(count)) : undefined} onClick={onToggle}>
      <Heart
        aria-hidden="true"
        className={cn("size-5", liked && (viewer ? "fill-viewer-liked text-viewer-liked" : "fill-liked text-liked"))}
      />
      {joined ? count : copy.likes.like}
    </Button>
  );
  if (joined) return button;
  return (
    <div className="flex items-center gap-grid-1">
      {button}
      {count == null ? null : (
        <span className="text-base text-text">{copy.likes.count(count)}</span>
      )}
    </div>
  );
}
