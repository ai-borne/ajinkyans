"use client";

import { useRef, useState } from "react";

// What a send has recorded about each photograph: the size that is actually sent, the bytes sent so far, which photographs can
// no longer be taken out because their send has begun, and which of those did not get through and wait to be tried again.
export type Transfer = {
  sizes: Record<string, number>;
  sent: Record<string, number>;
  locked: string[];
  waiting: string[];
};

const EMPTY: Transfer = { sizes: {}, sent: {}, locked: [], waiting: [] };

const without = (ids: string[], id: string) => ids.filter((entry) => entry !== id);

// The bookkeeping of one send, kept apart from the list (use-upload-queue) and from the network (use-upload-submit).
// The latest value is also kept in a ref, so a button press can ask "has this one started?" without waiting for a render.
export function useUploadTransfer() {
  const [state, setState] = useState<Transfer>(EMPTY);
  const latest = useRef<Transfer>(EMPTY);
  // Photographs the member took out during a send. The send skips them instead of sending them.
  const removed = useRef(new Set<string>());

  function commit(next: Transfer) {
    latest.current = next;
    setState(next);
  }

  return {
    state,
    // A photograph's send begins: its size is known and it can no longer be taken out.
    begin: (id: string, size: number) => {
      const current = latest.current;
      commit({
        sizes: { ...current.sizes, [id]: size },
        sent: { ...current.sent, [id]: 0 },
        locked: current.locked.includes(id) ? current.locked : [...current.locked, id],
        waiting: without(current.waiting, id),
      });
    },
    // It did not get through. The next try starts from its first byte, and until then it waits. It stays locked: the server may
    // have it already, with only the answer lost.
    wait: (id: string) => {
      const current = latest.current;
      const sent = id in current.sent ? { ...current.sent, [id]: 0 } : current.sent;
      commit({ ...current, sent, waiting: [...without(current.waiting, id), id] });
    },
    // Bytes sent so far. Never more than the photograph's size, and nothing is recorded for a send that has not begun.
    report: (id: string, loaded: number) => {
      const current = latest.current;
      const size = current.sizes[id];
      if (size === undefined) return;
      const sent = Math.max(0, Math.min(loaded, size));
      if (current.sent[id] === sent) return;
      commit({ ...current, sent: { ...current.sent, [id]: sent } });
    },
    isLocked: (id: string) => latest.current.locked.includes(id),
    markRemoved: (id: string) => void removed.current.add(id),
    wasRemoved: (id: string) => removed.current.has(id),
    // The attempt is over. Locks open; sizes and bytes stay, so a retry carries on from what was already sent.
    endAttempt: () => {
      removed.current.clear();
      const current = latest.current;
      if (current.locked.length > 0 || current.waiting.length > 0) commit({ ...current, locked: [], waiting: [] });
    },
    forget: (id: string) => {
      const { [id]: _size, ...sizes } = latest.current.sizes;
      const { [id]: _sent, ...sent } = latest.current.sent;
      commit({ sizes, sent, locked: without(latest.current.locked, id), waiting: without(latest.current.waiting, id) });
    },
    clear: () => {
      removed.current.clear();
      commit(EMPTY);
    },
  };
}

export type UploadTransfer = ReturnType<typeof useUploadTransfer>;
