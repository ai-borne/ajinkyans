"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { blockMember } from "@ajinkyans/core";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { devicePhotos } from "@/lib/device-photos";

/**
 * Blocking one member, offered after a report: ask, confirm, then block. Only their id is sent; the database fills in
 * the blocker and hides their photographs and notices from this member alone. Once blocked, every list is read again,
 * so the Feed shows none of their photographs, and the ones kept on this
 * device go too. A page that showed one of them (a photograph's own page) can no longer
 * be shown, so it leaves for `leaveTo`.
 */
export function useBlock(member: { id: string; name: string | null }, options: { leaveTo?: string } = {}) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const sending = useRef(false);
  const name = member.name ?? copy.block.someone;
  const { leaveTo } = options;

  const block = useCallback(async () => {
    if (!client || sending.current) return;
    sending.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const answer = await blockMember(client, member.id);
      if (!answer.ok) {
        setMessage(copy.block.failed);
        return;
      }
      await devicePhotos().forgetAllBy(member.id);
      setDone(true);
      setConfirming(false);
      setMessage(copy.block.blocked(name));
      await queries.invalidateQueries();
      if (leaveTo) router.push(leaveTo);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [client, member.id, name, queries, leaveTo, router]);

  return {
    name,
    confirming,
    ask: useCallback(() => setConfirming(true), []),
    cancel: useCallback(() => setConfirming(false), []),
    busy,
    done,
    message,
    block,
  };
}
