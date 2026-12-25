"use client";

import { Share2 } from "lucide-react";
import { copy } from "@/content/copy";
import type { ShareContext } from "@/lib/share-targets";
import { useShareSheet } from "@/view-models/use-share-sheet";
import { actionVariant, type ActionTone } from "./action-tone";
import { OpenShareSheet } from "./open-share-sheet";
import { Button } from "./ui/button";

// The Share button of one photograph, on its card, its page and in the viewer, and the one sheet it opens. A whole screen's Share is
// in the top bar.
export function ShareButton({ context, role, tone = "page" }: { context: ShareContext; role: string; tone?: ActionTone }) {
  const share = useShareSheet(context, { role });
  return (
    <>
      <Button type="button" variant={actionVariant[tone]} onClick={share.sheet.show}>
        <Share2 aria-hidden="true" className="size-5" />
        <span>{copy.share.open}</span>
      </Button>
      <OpenShareSheet share={share} />
    </>
  );
}
