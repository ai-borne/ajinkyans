"use client";

import { Share2 } from "lucide-react";
import { copy } from "@/content/copy";
import type { ShareContext } from "@/lib/share-targets";
import { useShareSheet } from "@/view-models/use-share-sheet";
import { ShareSheet } from "./share-sheet";
import { Button } from "./ui/button";

// The Share button every screen uses (the Feed, a Batch page, Me and the photo viewer) and the one sheet it opens.
export function ShareButton({
  context,
  role,
  variant = "outline",
}: {
  context: ShareContext;
  role: string;
  variant?: "outline" | "viewer";
}) {
  const share = useShareSheet(context, { role });
  return (
    <>
      <Button type="button" variant={variant} onClick={share.sheet.show}>
        <Share2 aria-hidden="true" className="size-5" />
        {copy.share.open}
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
