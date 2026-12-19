import { Heart } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

// The heart and its count. Its name is always "Like"; aria-pressed says whether the member has liked. The count is a
// number only: who liked is never shown here.
export function LikeButton({
  liked,
  count,
  tone = "page",
  onToggle,
}: {
  liked: boolean;
  count: number | null;
  tone?: "page" | "viewer";
  onToggle: () => void;
}) {
  const viewer = tone === "viewer";
  return (
    <div className="flex items-center gap-grid-1">
      <Button type="button" variant={viewer ? "viewer" : "outline"} aria-pressed={liked} className="min-w-11" onClick={onToggle}>
        <Heart
          aria-hidden="true"
          className={cn("size-5", liked && (viewer ? "fill-viewer-liked text-viewer-liked" : "fill-liked text-liked"))}
        />
        {copy.likes.like}
      </Button>
      {count == null ? null : (
        <span className={cn("text-base", viewer ? "text-on-viewer" : "text-text")}>{copy.likes.count(count)}</span>
      )}
    </div>
  );
}
