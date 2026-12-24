"use client";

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

// Report, in the action row under someone else's photograph, and the one sheet it opens: report, then the offer to
// block the uploader. The server's rules decide whether either is allowed.
export function ReportButton({
  photoId,
  uploader,
  tone = "page",
  leaveTo,
}: {
  photoId: string;
  uploader: Uploader;
  tone?: ActionTone;
  // Where to go once the uploader is blocked, when this page can no longer show their photograph.
  leaveTo?: string;
}) {
  const report = useReport(photoId);
  return (
    <>
      <Button type="button" variant={actionVariant[tone]} onClick={report.sheet.show}>
        <Flag aria-hidden="true" className="size-5" />
        {copy.report.open}
      </Button>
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
