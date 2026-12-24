import { Heart } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { actionVariant, type ActionTone } from "./action-tone";
import { Button } from "./ui/button";

// The heart and its count. aria-pressed says whether the member has liked. The count is a number only: who liked is never
// shown here. In the list of whole photographs ("card") the number stands beside the heart inside the button, with no box round
// them, and the button's name says it; elsewhere the name is "Like" and the count stands after the button.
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
  const card = tone === "card";
  const button = (
    <Button type="button" variant={actionVariant[tone]} aria-pressed={liked} aria-label={card ? (count == null ? copy.likes.like : copy.likes.likeWithCount(count)) : undefined} onClick={onToggle}>
      <Heart
        aria-hidden="true"
        className={cn("size-5", liked && (viewer ? "fill-viewer-liked text-viewer-liked" : "fill-liked text-liked"))}
      />
      {card ? count : copy.likes.like}
    </Button>
  );
  if (card) return button;
  return (
    <div className="flex items-center gap-grid-1">
      {button}
      {count == null ? null : (
        <span className={cn("text-base", viewer ? "text-on-viewer" : "text-text")}>{copy.likes.count(count)}</span>
      )}
    </div>
  );
}
