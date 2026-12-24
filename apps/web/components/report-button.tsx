"use client";

import type { ReactNode } from "react";
import { Flag } from "lucide-react";
import { copy } from "@/content/copy";
import { useBlock } from "@/view-models/use-block";
import { useReport } from "@/view-models/use-report";
import { actionVariant, type ActionTone } from "./action-tone";
import { BlockConfirm } from "./block-confirm";
import { ReportSheet } from "./report-sheet";
import { Button } from "./ui/button";

type Uploader = { id: string; name: string | null };

// The offer to block the uploader. It is drawn only once a report is sent, so its view-model starts only then.
function BlockOffer({ uploader, leaveTo }: { uploader: Uploader; leaveTo?: string }) {
  const block = useBlock(uploader, { leaveTo });
  return (
    <BlockConfirm
      name={block.name}
      confirming={block.confirming}
      busy={block.busy}
      done={block.done}
      message={block.message}
      onAsk={block.ask}
      onConfirm={() => void block.block()}
      onCancel={block.cancel}
    />
  );
}

type Reported = {
  photoId: string;
  uploader: Uploader;
  // Where to go once the uploader is blocked, when this page can no longer show their photograph.
  leaveTo?: string;
};

// Report, in the action row under someone else's photograph.
export function ReportButton({ tone = "page", ...reported }: Reported & { tone?: ActionTone }) {
  return (
    <ReportFlow {...reported}>
      {(open) => (
        <Button type="button" variant={actionVariant[tone]} onClick={open}>
          <Flag aria-hidden="true" className="size-5" />
          {copy.report.open}
        </Button>
      )}
    </ReportFlow>
  );
}

// Whatever starts a report, and the one sheet it opens: report, then the offer to block the uploader. The server's rules decide
// whether either is allowed.
export function ReportFlow({ photoId, uploader, leaveTo, children }: Reported & { children: (open: () => void) => ReactNode }) {
  const report = useReport(photoId);
  return (
    <>
      {children(report.sheet.show)}
      <ReportSheet
        open={report.sheet.open}
        onClose={report.sheet.close}
        dialogRef={report.sheet.dialogRef}
        reasons={report.reasons}
        reason={report.reason}
        onReason={report.choose}
        note={report.note}
        onNote={report.setNote}
        noteMax={report.noteMax}
        noteHint={report.noteHint}
        busy={report.busy}
        canSend={report.canSend}
        sent={report.sent}
        message={report.message}
        onSend={() => void report.send()}
        after={<BlockOffer uploader={uploader} leaveTo={leaveTo} />}
      />
    </>
  );
}
