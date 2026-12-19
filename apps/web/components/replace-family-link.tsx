"use client";

import { copy } from "@/content/copy";
import { useReplaceFamilyLink } from "@/view-models/use-replace-family-link";
import { ShareStatus } from "./share-status";
import { Button } from "./ui/button";

// Settings, Admin section: replacing the family link. Settings shows it to admins only; the route checks again.
export function ReplaceFamilyLink() {
  const link = useReplaceFamilyLink();
  return (
    <div className="grid gap-grid-2">
      <p className="text-base text-text-muted">{copy.glance.replaceNote}</p>
      <Button type="button" variant="outline" className="w-full sm:w-fit" disabled={link.busy} onClick={() => void link.replace()}>
        {link.busy ? copy.glance.copying : copy.glance.rotate}
      </Button>
      <ShareStatus message={link.message} fallbackUrl={link.fallbackUrl} />
    </div>
  );
}
