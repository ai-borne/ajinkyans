"use client";

import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { useShareLinks } from "@/view-models/use-share-links";
import { Button } from "./ui/button";

// Settings' list of the member's own family links that still work, each with its batch, when it ends, and Revoke. Its
// heading is the Settings section it sits in. No token or hash ever reaches this list.
export function ShareLinksList() {
  const links = useShareLinks();
  return (
    <div className="grid gap-grid-2">
      <p className="text-small text-text-muted">{copy.shared.linksLede(SHARE_LINK_HOURS)}</p>
      {links.loading ? (
        <p role="status">{copy.shared.loading}</p>
      ) : links.failed ? (
        <p role="alert">{copy.shared.loadFailed}</p>
      ) : links.links.length === 0 ? (
        <p>{copy.shared.linksEmpty}</p>
      ) : (
        <ul className="grid gap-grid-1">
          {links.links.map((link) => (
            <li key={link.id} className="flex flex-wrap items-center justify-between gap-grid-2">
              <span className="grid">
                <span className="text-base text-text">{link.name}</span>
                <span className="text-small text-text-muted">{link.ends}</span>
              </span>
              <Button
                type="button"
                variant="outline"
                aria-label={copy.shared.revokeNamed(link.name)}
                disabled={links.busyId === link.id}
                onClick={() => void links.revoke(link.id)}
              >
                {copy.shared.revoke}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
