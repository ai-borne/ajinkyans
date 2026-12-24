"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { browserShare, type NativeShare, type PhotoShareResult, type ShareResult } from "@/lib/native-share";
import { loadPhotoFile, type PhotoToSend } from "@/lib/photo-file";
import { requestShareLink, type ShareLinkAnswer } from "@/lib/share-link-request";
import { shareTargets, type ShareContext, type ShareOption, type ShareOptionId } from "@/lib/share-targets";
import { batchInviteLink } from "@/lib/whatsapp-share";
import { openBatchShare, type ShareDeps } from "./share-batch";
import { useSheet } from "./use-sheet";

/** What the sheet uses from the outside world. The browser's own are used unless a test hands in others. */
export type ShareSheetDeps = {
  native: NativeShare;
  request: (batchYear: number) => Promise<ShareLinkAnswer>;
  loadPhoto: (photo: PhotoToSend) => Promise<File | null>;
  open: ShareDeps["open"];
  origin: string;
};

function withBrowser(given: Partial<ShareSheetDeps>): ShareSheetDeps {
  return {
    native: browserShare(),
    request: (batchYear) => requestShareLink(batchYear),
    loadPhoto: (photo) => loadPhotoFile(photo),
    open: (url, target, features) => void window.open(url, target, features),
    origin: window.location.origin,
    ...given,
  };
}

type Words = { copied: string; blocked: string; failed: string };
type Said = { message: string | null; showLink: boolean };
const membersWords: Words = { copied: copy.share.copied, blocked: copy.share.blocked, failed: copy.share.failed };
const familyWords: Words = { copied: copy.share.familyCopied(SHARE_LINK_HOURS), blocked: copy.share.familyReady, failed: copy.share.familyFailed };
const busyLabels: Partial<Record<ShareOptionId, string>> = { "family-link": copy.share.familyCopying, "send-photo": copy.share.photoPreparing };

/** What to say after sharing a link, and whether to show it to copy by hand. Nothing when it went or the member closed it. */
function outcome(result: ShareResult, words: Words): Said {
  switch (result) {
    case "copied":
      return { message: words.copied, showLink: false };
    case "blocked":
      return { message: words.blocked, showLink: true };
    case "refused":
      return { message: words.failed, showLink: false };
    case "shared":
    case "cancelled":
      return { message: null, showLink: false };
  }
}

/** What to say after sending a photograph: nothing when it went or was closed, where it was saved, or that it failed. */
function photoOutcome(result: PhotoShareResult): string | null {
  if (result === "saved") return copy.share.photoSaved;
  if (result === "refused") return copy.share.photoFailed;
  return null;
}

/**
 * The one Share sheet: its options for what the member is looking at, and running the one they choose. A photograph is
 * sent as itself (its screen-size copy, read as soon as the sheet opens so the share sheet can open at once), with one
 * line and the Join link. A batch's family link is made by the server once each time the sheet is opened; opening the
 * sheet again makes a fresh one. A closed sheet says nothing and shows no link.
 */
export function useShareSheet(context: ShareContext, viewer: { role: string }, deps: Partial<ShareSheetDeps> = {}) {
  const sheet = useSheet();
  const [busy, setBusy] = useState<ShareOptionId | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const familyUrl = useRef<string | null>(null);
  const photoFile = useRef<Promise<File | null> | null>(null);
  const depsRef = useRef(deps);
  const targets = useMemo(() => shareTargets(context, viewer), [context, viewer]);

  useEffect(() => {
    depsRef.current = deps;
  });

  // Each opening starts afresh: no family link yet, the photograph read again, and the last message and link gone.
  const { show: showSheet } = sheet;
  const show = useCallback(() => {
    familyUrl.current = null;
    const send = targets.find((target) => target.id === "send-photo");
    photoFile.current = send?.id === "send-photo" ? withBrowser(depsRef.current).loadPhoto(send.photo) : null;
    setMessage(null);
    setFallbackUrl(null);
    showSheet();
  }, [showSheet, targets]);

  const choose = useCallback(
    async (id: ShareOptionId) => {
      const option = targets.find((target) => target.id === id);
      if (!option) return;
      const { native, request, loadPhoto, open, origin } = withBrowser(depsRef.current);
      setMessage(null);
      setFallbackUrl(null);
      if (option.id === "whatsapp-batch") {
        openBatchShare(batchInviteLink({ year: option.year, origin }), open);
        return;
      }

      async function sendPhoto(photo: PhotoToSend) {
        const file = await (photoFile.current ?? loadPhoto(photo));
        if (!file) return setMessage(copy.share.photoFailed);
        setMessage(photoOutcome(await native.sharePhoto({ file, text: copy.share.photoText, joinUrl: `${origin}/` })));
      }

      async function shareLink(chosen: Extract<ShareOption, { id: "members-link" | "family-link" }>) {
        let url = chosen.id === "members-link" ? `${origin}${chosen.path}` : familyUrl.current;
        if (url == null && chosen.id === "family-link") {
          const answer = await request(chosen.year);
          if ("error" in answer) return setMessage(answer.error);
          url = familyUrl.current = answer.url;
        }
        if (url == null) return;
        const said = outcome(await native.share({ title: copy.brand, url }), chosen.id === "members-link" ? membersWords : familyWords);
        setMessage(said.message);
        setFallbackUrl(said.showLink ? url : null);
      }

      setBusy(option.id);
      try {
        await (option.id === "send-photo" ? sendPhoto(option.photo) : shareLink(option));
      } finally {
        setBusy(null);
      }
    },
    [targets],
  );

  const options = targets.map((target) => ({
    id: target.id,
    label: busy === target.id ? (busyLabels[target.id] ?? target.label) : target.label,
    note: target.note,
    disabled: busy != null,
  }));

  return {
    sheet: { ...sheet, show },
    title: copy.share.title,
    options,
    busy,
    message: sheet.open ? message : null,
    fallbackUrl: sheet.open ? fallbackUrl : null,
    choose,
  };
}
