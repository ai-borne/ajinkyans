"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { requestFamilyLink, type FamilyLinkAnswer } from "@/lib/family-link-request";
import { browserShare, type NativeShare, type ShareResult } from "@/lib/native-share";
import { shareTargets, type ShareContext, type ShareOptionId } from "@/lib/share-targets";
import { batchInviteLink } from "@/lib/whatsapp-share";
import { openBatchShare, type ShareDeps } from "./share-batch";
import { useSheet } from "./use-sheet";

/** What the sheet uses from the outside world. The browser's own are used unless a test hands in others. */
export type ShareSheetDeps = {
  native: NativeShare;
  request: (kind: "make") => Promise<FamilyLinkAnswer>;
  open: ShareDeps["open"];
  origin: string;
};

function browserDeps(): ShareSheetDeps {
  return {
    native: browserShare(),
    request: (kind) => requestFamilyLink(kind),
    open: (url, target, features) => void window.open(url, target, features),
    origin: window.location.origin,
  };
}

type Words = { copied: string; blocked: string; failed: string };
const membersWords: Words = { copied: copy.share.copied, blocked: copy.share.blocked, failed: copy.share.failed };
const familyWords: Words = { copied: copy.glance.copied, blocked: copy.glance.ready, failed: copy.glance.failed };

/** What to say after sharing, and whether to show the link to copy by hand. Nothing when it went or the member closed it. */
function outcome(result: ShareResult, words: Words): { message: string | null; showLink: boolean } {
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

/**
 * The one Share sheet: its options for what the member is looking at, and running the one they choose. Sharing goes
 * through lib/native-share.ts, so a phone gets its system share sheet and a computer copies. The family link is asked
 * of the server once each time the sheet is opened. A closed sheet says nothing and shows no link.
 */
export function useShareSheet(context: ShareContext, viewer: { role: string }, deps: Partial<ShareSheetDeps> = {}) {
  const sheet = useSheet();
  const [busy, setBusy] = useState<ShareOptionId | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const familyUrl = useRef<string | null>(null);
  const depsRef = useRef(deps);
  const targets = useMemo(() => shareTargets(context, viewer), [context, viewer]);

  useEffect(() => {
    depsRef.current = deps;
  });

  // Each opening starts afresh: the family link is asked for again, and the last message and link are gone.
  const { show: showSheet } = sheet;
  const show = useCallback(() => {
    familyUrl.current = null;
    setMessage(null);
    setFallbackUrl(null);
    showSheet();
  }, [showSheet]);

  const choose = useCallback(
    async (id: ShareOptionId) => {
      const option = targets.find((target) => target.id === id);
      if (!option) return;
      const { native, request, open, origin } = { ...browserDeps(), ...depsRef.current };
      setMessage(null);
      setFallbackUrl(null);
      if (option.id === "whatsapp-batch") {
        openBatchShare(batchInviteLink({ year: option.year, origin }), open);
        return;
      }
      setBusy(option.id);
      try {
        let url = option.id === "members-link" ? `${origin}${option.path}` : familyUrl.current;
        if (url == null) {
          const answer = await request("make");
          if ("error" in answer) {
            setMessage(answer.error);
            return;
          }
          url = familyUrl.current = answer.url;
        }
        const said = outcome(await native.share({ title: copy.brand, url }), option.id === "members-link" ? membersWords : familyWords);
        setMessage(said.message);
        setFallbackUrl(said.showLink ? url : null);
      } finally {
        setBusy(null);
      }
    },
    [targets],
  );

  const options = targets.map((target) => ({
    id: target.id,
    label: busy === "family-link" && target.id === "family-link" ? copy.glance.copying : target.label,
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
