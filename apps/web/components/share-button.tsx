"use client";

import type { ShareContext } from "@/lib/share-targets";
import { useShareSheet } from "@/view-models/use-share-sheet";
import { actionVariant, type ActionTone } from "./action-tone";
import { ShareFace } from "./archive-header";
import { ShareSheet } from "./share-sheet";
import { Button } from "./ui/button";

// The Share button every screen uses (the Feed, a Batch page, Me and the photo viewer) and the one sheet it opens.
export function ShareButton({
  context,
  role,
  tone = "page",
  compact = false,
}: {
  context: ShareContext;
  role: string;
  tone?: ActionTone;
  // Only the icon on a phone, where it stands in a full row.
  compact?: boolean;
}) {
  const share = useShareSheet(context, { role });
  return (
    <>
      <Button type="button" variant={actionVariant[tone]} onClick={share.sheet.show}>
        <ShareFace compact={compact} />
      </Button>
      <ShareSheet
        open={share.sheet.open}
        onClose={share.sheet.close}
        dialogRef={share.sheet.dialogRef}
        title={share.title}
        options={share.options}
        message={share.message}
        fallbackUrl={share.fallbackUrl}
        onChoose={(id) => void share.choose(id)}
      />
    </>
  );
}
