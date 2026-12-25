"use client";

import { useStatusRibbon } from "@/view-models/use-status-ribbon";

// One slim band under the header, there only while the phone is offline or a photograph waits. Its region is always on the page, so a
// screen reader is told when the words change. It pads itself clear of a phone's rounded corners, as the header does.
export function StatusRibbon() {
  const line = useStatusRibbon();
  return (
    <div role="status">
      {line ? (
        <div className="border-b border-border-subtle bg-surface-sunken pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
          <p className="mx-auto max-w-6xl px-gutter py-2 text-base text-text">{line}</p>
        </div>
      ) : null}
    </div>
  );
}
