"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { uploadStore, type UnsentPhoto } from "@/lib/upload-store";

/**
 * Opens the store of photographs still to be sent (lib/upload-store.ts) for the member who is signed in, and hands over what an earlier
 * visit left there. When the member layout goes, the next page to open may go on with whatever is left. Gives whose they are.
 */
export function useUnsentPhotos({
  memberId,
  onFound,
  onOtherMember,
}: {
  memberId: string | null;
  onFound: (photos: readonly UnsentPhoto[]) => void;
  /** Somebody else has signed in on this page. Nothing of the last member's may stay. */
  onOtherMember: () => void;
}) {
  const member = useRef<string | null>(null);
  const found = useEffectEvent(onFound);
  const otherMember = useEffectEvent(onOtherMember);

  // Not knowing the member, as when the server could not look them up, is no reason to throw anything away.
  useEffect(() => {
    if (!memberId) return;
    if (member.current && member.current !== memberId) otherMember();
    member.current = memberId;
    let gone = false;
    void uploadStore()
      .openFor(memberId)
      .then((photos) => {
        if (!gone && photos.length > 0) found(photos);
      });
    return () => {
      gone = true;
    };
  }, [memberId]);

  useEffect(() => () => void uploadStore().letGo(), []);

  return member;
}
