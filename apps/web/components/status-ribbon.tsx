"use client";

import { copy } from "@/content/copy";
import { useStatusRibbon } from "@/view-models/use-status-ribbon";

// One slim band under the header: how an upload is going on every tab, and when the phone is offline. Its region is always on the page, so
// a screen reader is told when the words change. It pads itself clear of a phone's rounded corners, as the header does. The button is
// there only for photographs that need the member.
export function StatusRibbon() {
  const { line, onShow } = useStatusRibbon();
  return (
    <div role="status">
      {line ? (
        <div className="border-b border-border-subtle bg-surface-sunken pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-grid-2 px-gutter">
            <p className="py-2 text-base text-text">{line}</p>
            {onShow ? (
              <button type="button" onClick={onShow} className="touch-target shrink-0 text-base text-action">
                {copy.status.show}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
