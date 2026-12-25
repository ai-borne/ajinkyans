"use client";

import { copy } from "@/content/copy";
import { useBlockedMembers } from "@/view-models/use-blocked-members";
import { Button } from "./ui/button";

// Settings' list of the members this member has blocked, each with Unblock. Its heading is the Settings section it
// sits in. The view-model reads only the member's own blocks and names, never a school number.
export function BlockedList() {
  const blocked = useBlockedMembers();
  return (
    <div className="grid gap-grid-2">
      <p className="text-small text-text-muted">{copy.block.listLede}</p>
      {blocked.loading ? (
        <p role="status">{copy.block.loading}</p>
      ) : blocked.failed ? (
        <p role="alert">{copy.block.loadFailed}</p>
      ) : blocked.members.length === 0 ? (
        <p>{copy.block.empty}</p>
      ) : (
        <ul className="grid gap-grid-1">
          {blocked.members.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center justify-between gap-grid-2">
              <span className="text-base text-text">{member.name}</span>
              <Button
                type="button"
                variant="outline"
                aria-label={copy.block.unblockNamed(member.name)}
                disabled={blocked.busyId === member.id}
                onClick={() => void blocked.unblock(member.id)}
              >
                {copy.block.unblock}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
