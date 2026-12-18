"use client";

import { copy } from "@/content/copy";
import { useFamilyLink } from "@/view-models/use-family-link";
import { Button } from "./ui/button";

const linkField = "h-10 w-full rounded-md border border-maroon-800/20 bg-white px-3";

export function FamilyLink({ canRotate }: { canRotate: boolean }) {
  const link = useFamilyLink();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={link.copy} disabled={link.busy}>
          {link.busy ? copy.glance.copying : copy.glance.copy}
        </Button>
        {canRotate ? (
          <Button type="button" variant="outline" onClick={link.rotate} disabled={link.busy}>
            {copy.glance.rotate}
          </Button>
        ) : null}
      </div>
      {link.url ? <input readOnly value={link.url} className={linkField} aria-label={copy.glance.copy} /> : null}
      {link.message ? <p className="text-base text-ink-900">{link.message}</p> : null}
    </div>
  );
}
