"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type MouseEvent } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import type { UploadDoor } from "@/components/upload-door";
import { goToTop } from "@/lib/page-top";
import { afterStepBack } from "@/lib/step-back";
import { useSheet } from "./use-sheet";
import { useUpload } from "./use-upload";

/**
 * The upload in the member layout: one for every tab, in a sheet that opens over any of them. Closing the sheet or changing tabs leaves
 * a send as it is, and the band under the header goes on telling how far it is. `door` is what the rest of the app has of it.
 */
export function useUploadHost(siteKey: string) {
  const pathname = usePathname();
  const sheet = useSheet();
  const { show, close, dismiss } = sheet;
  const [memberId, belongsTo] = useState<string | null>(null);
  const [batchYear, setBatchYear] = useState<number | null>(null);
  const [added, setAdded] = useState(0);
  const watching = useRef(false);
  const upload = useUpload(siteKey, {
    memberId,
    watched: () => watching.current,
    onAdded: () => setAdded((times) => times + 1),
    // With the sheet closed nobody sees what it says at the end.
    onFinished: ({ sentences }) => void (watching.current || toast.success(sentences.join(" "))),
  });

  // A link in the sheet led to another page. The sheet's own step in the history is behind that one now, so none is taken back. A sheet
  // that was not open yet belongs to the new page, whose address asked for it.
  const before = useRef(pathname);
  useEffect(() => {
    if (before.current !== pathname && watching.current) dismiss();
    before.current = pathname;
  }, [dismiss, pathname]);

  const closed = useEffectEvent(upload.onClosed);
  useEffect(() => {
    if (watching.current && !sheet.open) closed();
    watching.current = sheet.open;
  }, [sheet.open]);

  const open = useCallback(
    (year: number | null) => {
      setBatchYear(year);
      show();
    },
    [show],
  );
  const { stop } = upload;
  const door: UploadDoor = useMemo(() => ({ open, belongsTo, stop, added }), [open, stop, added]);

  // "Open the archive", for somebody who is on the Feed already: the sheet closes and the newest photographs are read again.
  function onSeeAdded(event: MouseEvent) {
    if (upload.finished?.path !== pathname) return;
    event.preventDefault();
    close();
    const showNewest = () => {
      goToTop();
      setAdded((times) => times + 1);
    };
    if (!afterStepBack(showNewest)) showNewest();
  }

  return { upload, sheet, door, batchYear, onSeeAdded };
}
