"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import type { UploadDoor } from "@/components/upload-door";
import { copy } from "@/content/copy";
import { archiveBatchYear } from "@/lib/archive-presentation";
import { goToTop } from "@/lib/page-top";
import { photoSource } from "@/lib/photo-source";
import { privacyNoteSeen, sawPrivacyNote } from "@/lib/privacy-note";
import { afterStepBack } from "@/lib/step-back";
import { deviceStorage } from "@/lib/theme";
import { splitPhotos } from "@/lib/upload-accept";
import { openBatchShare } from "./share-batch";
import { useSheet } from "./use-sheet";
import { useUpload } from "./use-upload";
import { useUploadMessagesGo } from "./use-upload-messages-go";

/** What a member is told at the end, when the sheet is closed. Each way on is null where there is none. */
export type UploadNews = { sentences: string[]; onView: (() => void) | null; onTell: (() => void) | null };

/**
 * The upload in the member layout: one for every tab, in a sheet that opens over any of them. The sheet closes when the member posts;
 * that, closing it and changing tabs leave a send as it is, and the band under the header goes on telling how far it is. `door` is what
 * the rest of the app has of it, and `tell` shows the member how it ended.
 */
export function useUploadHost(tell: (news: UploadNews) => void) {
  const pathname = usePathname();
  const router = useRouter();
  const sheet = useSheet();
  useUploadMessagesGo();
  const { show, close, dismiss } = sheet;
  const [member, setMember] = useState<{ id: string | null; passoutYear: number | null }>({ id: null, passoutYear: null });
  const [batchYear, setBatchYear] = useState<number | null>(null);
  const [fullNote, setFullNote] = useState(true);
  const [added, setAdded] = useState(0);
  const watching = useRef(false);
  const at = useRef(pathname);
  const upload = useUpload({
    memberId: member.id,
    watched: () => watching.current,
    onAdded: () => setAdded((times) => times + 1),
    // With the sheet closed nobody sees what it says at the end.
    onFinished: ({ news, path, shareLink }) => {
      if (watching.current) return;
      tell({ sentences: news, onView: path === null ? null : () => see(path), onTell: shareLink === null ? null : () => openBatchShare(shareLink) });
    },
  });
  // For what comes back after the member has been with their photographs for a while.
  const latest = useRef(upload);
  useEffect(() => {
    latest.current = upload;
  });

  // Leads to what was added. On the Feed already, the newest photographs are read again.
  function see(path: string) {
    if (path !== at.current) return router.push(path);
    goToTop();
    setAdded((times) => times + 1);
  }

  // A link in the sheet led to another page. The sheet's own step in the history is behind that one now, so none is taken back. A sheet
  // that was not open yet belongs to the new page, whose address asked for it.
  useEffect(() => {
    if (at.current !== pathname && watching.current) dismiss();
    at.current = pathname;
  }, [dismiss, pathname]);

  const closed = useEffectEvent(upload.onClosed);
  useEffect(() => {
    if (watching.current && !sheet.open) closed();
    watching.current = sheet.open;
  }, [sheet.open]);

  const open = useCallback(
    (year: number | null) => {
      setBatchYear(year);
      setFullNote(!privacyNoteSeen(deviceStorage()));
      show();
    },
    [show],
  );

  /** The member's photographs, into the upload. Says whether any came. Nothing may be waited for before they are asked for. */
  const addPhotographs = useCallback(async (): Promise<boolean> => {
    const files = await photoSource.choose(MAX_PHOTOS_PER_POST - latest.current.previews.length);
    if (files.length === 0) return false;
    // Those of an earlier visit began to go in the meantime, and the upload takes no others until they are through.
    if (latest.current.busy) toast.error(copy.upload.notNow);
    else latest.current.onFiles(files);
    return splitPhotos(files).photos.length > 0;
  }, []);

  const choose = useCallback(
    (year: number | null) => {
      // A send that is going on, or photographs that wait for the member, come before new ones: the sheet has them, and a + of its own.
      if (latest.current.busy || latest.current.previews.length > 0) open(year);
      else void addPhotographs().then((some) => void (some && open(year)));
    },
    [addPhotographs, open],
  );
  const belongsTo = useCallback((id: string | null, passoutYear: number | null) => setMember({ id, passoutYear }), []);
  const { stop } = upload;
  const door: UploadDoor = useMemo(() => ({ choose, open, belongsTo, stop, added }), [choose, open, belongsTo, stop, added]);

  // The sheet closes as soon as the member posts. From then on it is told outside the sheet how it goes, also while that is still closing.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const begins = upload.submitEnabled;
    void upload.onSubmit(event);
    if (!begins) return;
    sawPrivacyNote(deviceStorage());
    watching.current = false;
    close();
  }

  // "Open the archive" in the sheet, for somebody who is on the Feed already: the sheet closes first.
  function onSeeAdded(event: MouseEvent) {
    if (upload.finished?.path !== pathname) return;
    event.preventDefault();
    close();
    const showNewest = () => see(pathname);
    if (!afterStepBack(showNewest)) showNewest();
  }

  return {
    upload: { ...upload, onSubmit },
    sheet,
    door,
    batchYear: batchYear ?? archiveBatchYear(member.passoutYear),
    fullNote,
    onChoose: () => void addPhotographs(),
    onSeeAdded,
  };
}
