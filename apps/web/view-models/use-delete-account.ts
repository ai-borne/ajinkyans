"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchDeletionPreview } from "@ajinkyans/core";
import { useOptionalSupabase } from "@/components/providers-context";
import { useUploadDoor } from "@/components/upload-door";
import { copy } from "@/content/copy";
import { AFTER_ACCOUNT_DELETE_PATH, requestAccountDeletion } from "@/lib/account-delete-request";
import type { AccountReturn } from "@/lib/account-return";
import { clearDeviceOnSignOut } from "@/lib/clear-device";
import { deletionLines } from "./account-deletion-lines";
import type { HumanCheckWidget } from "@/lib/human-check";
import { isAppleReturn, useAppleOff } from "./use-apple-off";
import { useSheet } from "./use-sheet";
import { useUnsentCount } from "./use-unsent-count";

const words = copy.settings.deleteAccount;

// Once the account is gone, a full load of the home page, so nothing of the member's stays in this tab's memory.
function leaveForHome() {
  window.location.replace(AFTER_ACCOUNT_DELETE_PATH);
}

/**
 * Settings' "Delete my account": each opening of the sheet reads the database's preview afresh (what will go, and
 * whether this is the last admin), and starts with nothing typed. Delete is possible only when the typed number is the
 * member's own, Turnstile has passed and the preview allows it. The server checks every one of those again and does the
 * deleting, a few photographs' files a round; this only asks, says how many are left as the rounds go, then leaves for
 * the home page, or shows the server's sentence and asks Turnstile again.
 */
export function useDeleteAccount({
  schoolNumber,
  apple: connected = false,
  back = null,
  leave = leaveForHome,
}: {
  schoolNumber: string;
  // Whether Apple is connected, and how a visit to Apple from here ended.
  apple?: boolean;
  back?: AccountReturn | null;
  leave?: () => void;
}) {
  const apple = useAppleOff({ connected, back });
  const client = useOptionalSupabase();
  const { stop } = useUploadDoor();
  const sheet = useSheet();
  const { count: unsent } = useUnsentCount(sheet.open);
  const [opening, setOpening] = useState(0);
  const [typed, setTyped] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const widget = useRef<HumanCheckWidget | null>(null);
  const sending = useRef(false);

  const query = useQuery({
    queryKey: ["account-deletion-preview", opening],
    queryFn: async () => {
      const preview = client ? await fetchDeletionPreview(client) : null;
      if (!preview) throw new Error(words.loadFailed);
      return preview;
    },
    enabled: sheet.open,
    gcTime: 0,
  });
  const preview = sheet.open ? (query.data ?? null) : null;

  const { show: showSheet } = sheet;
  const show = useCallback(() => {
    setOpening((count) => count + 1);
    setTyped("");
    setToken("");
    setMessage(null);
    showSheet();
  }, [showSheet]);

  // Back from Apple, the sheet opens again where the member left it.
  const returned = useRef(isAppleReturn(back));
  useEffect(() => {
    if (!returned.current) return;
    returned.current = false;
    show();
  }, [show]);

  const onToken = useCallback((value: string) => setToken(value), []);
  const onReady = useCallback((ready: HumanCheckWidget) => {
    widget.current = ready;
  }, []);

  const withoutApple = apple.step === "without";
  const { again: askAppleAgain } = apple;
  const matches = typed.trim() === schoolNumber;
  const canDelete = matches && token !== "" && preview != null && !preview.lastAdmin && !busy;

  const remove = useCallback(async () => {
    if (sending.current || !canDelete) return;
    sending.current = true;
    setBusy(true);
    setMessage(null);
    setLeft(null);
    // Nothing more may arrive while the server deletes. If it refuses, the photographs are still here and can be sent again.
    stop();
    const answer = await requestAccountDeletion(
      { schoolNumber: typed.trim(), turnstileToken: token, ...(withoutApple && { withoutApple }) },
      { onProgress: setLeft },
    );
    if ("ok" in answer) {
      await clearDeviceOnSignOut();
      leave();
      return;
    }
    setLeft(null);
    if (answer.appleFirst) askAppleAgain(answer.error);
    else setMessage(answer.error);
    setToken("");
    widget.current?.reset();
    sending.current = false;
    setBusy(false);
  }, [askAppleAgain, canDelete, leave, stop, token, typed, withoutApple]);

  return {
    apple,
    sheet: { ...sheet, show },
    preview: {
      loading: sheet.open && query.isLoading,
      failed: sheet.open && query.isError,
      lines: preview ? deletionLines(preview) : [],
      lastAdmin: preview?.lastAdmin ?? false,
    },
    unsent: unsent > 0 ? words.notSent(unsent) : null,
    typed,
    setTyped,
    matches,
    onToken,
    onReady,
    canDelete,
    busy,
    // While the server deletes the photographs' files round by round: how many are left. Null otherwise.
    progress: busy && left !== null ? words.deletingLeft(left) : null,
    message,
    remove,
  };
}
