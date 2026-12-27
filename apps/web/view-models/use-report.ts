"use client";

import { useCallback, useRef, useState } from "react";
import { REPORT_NOTE_MAX, REPORT_REASONS, reportPhoto, type ReportReason, type ReportResult } from "@ajinkyans/core";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { reportRefusedSave } from "@/lib/refused-save";
import { useSheet } from "./use-sheet";

type Refusal = Extract<ReportResult, { ok: false }>["reason"];

// What the member is told when a report is refused, all from the content file. Nothing says who else reported.
const refusalWords: Record<Refusal, string> = {
  already_reported: copy.report.alreadyReported,
  daily_limit: copy.report.dailyLimit,
  note_too_long: copy.report.noteTooLong(REPORT_NOTE_MAX),
  failed: copy.report.failed,
};

const reasons = REPORT_REASONS.map((value) => ({ value, label: copy.report.reasons[value] }));

/**
 * Reporting one photograph from its Report sheet: pick a reason, add a note if wanted, send, then thanks. Only the
 * photograph, the reason and the note are sent; the database fills in the reporter and its rules decide (one open
 * report per member per photograph, a daily cap, never one's own photograph). Each opening of the sheet starts afresh.
 */
export function useReport(photoId: string) {
  const client = useOptionalSupabase();
  const sheet = useSheet();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const sending = useRef(false);

  const { show: showSheet } = sheet;
  const show = useCallback(() => {
    setReason(null);
    setNote("");
    setSent(false);
    setMessage(null);
    showSheet();
  }, [showSheet]);

  const send = useCallback(async () => {
    if (!client || reason == null || sending.current) return;
    sending.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const answer = await reportPhoto(client, { photoId, reason, note });
      if (answer.ok) setSent(true);
      else {
        reportRefusedSave("report", answer.code);
        setMessage(refusalWords[answer.reason]);
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [client, photoId, reason, note]);

  return {
    sheet: { ...sheet, show },
    reasons,
    reason,
    choose: setReason,
    note,
    setNote,
    noteMax: REPORT_NOTE_MAX,
    noteHint: copy.report.noteHint(REPORT_NOTE_MAX),
    canSend: client != null && reason != null && !busy,
    busy,
    sent,
    message,
    send,
  };
}
