import type { RefObject } from "react";
import { copy } from "@/content/copy";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

// The question before leaving a form with a change that is not saved. When it is asked is in view-models/use-unsaved-changes.ts.
export function UnsavedQuestion({
  asking,
  stay,
  leave,
  dialogRef,
}: {
  asking: boolean;
  stay: () => void;
  leave: () => void;
  dialogRef: RefObject<HTMLElement | null>;
}) {
  const words = copy.profile.unsaved;
  return (
    <Sheet open={asking} onClose={stay} dialogRef={dialogRef} title={words.title}>
      <p className="text-base text-text">{words.body}</p>
      <div className="flex flex-wrap gap-grid-2">
        <Button type="button" onClick={stay}>
          {words.stay}
        </Button>
        <Button type="button" variant="outline" onClick={leave}>
          {words.leave}
        </Button>
      </div>
    </Sheet>
  );
}
