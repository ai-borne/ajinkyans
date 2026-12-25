"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { addSelection, attachRowStatus, nextStamp, removeSelection } from "@/lib/upload-selection";
import { dropPhoto, type UploadRow } from "./upload-queue";

export type UploadItem = { id: string; file: File; previewUrl: string };

// The photographs the member has chosen and how each send went. It knows nothing about the network.
// `busyRef` is true while a send is in progress; photographs cannot be added then, and one can be taken out only
// when `removableWhileBusy` says the send has not reached it. `onRemoved` tells the send it was taken out.
export function useUploadQueue({
  busyRef,
  removableWhileBusy,
  onRemoved,
}: {
  busyRef: MutableRefObject<boolean>;
  removableWhileBusy?: (id: string) => boolean;
  onRemoved?: (id: string) => void;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [picker, setPicker] = useState(0);
  const itemsRef = useRef<UploadItem[]>([]);
  // The next photograph number. It only grows, so a removed photograph's id is never given to a new one.
  const stampFloor = useRef(0);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, []);

  function onFiles(list: FileList | File[]) {
    if (busyRef.current) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    const created = incoming.map((file) => URL.createObjectURL(file));
    const floor = stampFloor.current;
    const chosen = addSelection(itemsRef.current, incoming, floor);
    stampFloor.current = nextStamp(chosen, floor);
    const kept = new Set(chosen.map((item) => item.id));
    setItems((current) => {
      const selected = addSelection(current, incoming, floor);
      const known = new Map(current.map((item) => [item.id, item.previewUrl]));
      let fresh = 0;
      return selected.map((item) => {
        const existing = known.get(item.id);
        if (existing) return { id: item.id, file: item.file, previewUrl: existing };
        const previewUrl = created[fresh] ?? URL.createObjectURL(item.file);
        fresh += 1;
        return { id: item.id, file: item.file, previewUrl };
      });
    });
    setRows((current) => current.filter((row) => kept.has(row.id)));
  }

  // Takes one photograph out and lets go of its preview address. Returns what is left, or null when a send has
  // already reached that photograph and nothing changed.
  function remove(id: string): { items: UploadItem[]; rows: UploadRow[] } | null {
    if (busyRef.current && !(removableWhileBusy?.(id) ?? false)) return null;
    const existed = itemsRef.current.some((item) => item.id === id);
    const remaining = dropPhoto(itemsRef.current, id, (previewUrl) => URL.revokeObjectURL(previewUrl));
    const remainingRows = removeSelection(rows, id);
    setItems(remaining);
    setRows(remainingRows);
    if (existed) onRemoved?.(id);
    return { items: remaining, rows: remainingRows };
  }

  // Lets go of photographs that are added. One that could not be stays, with its explanation. The picker's new key clears the browser's own file choice.
  function release(snapshot: readonly UploadItem[]) {
    for (const item of snapshot) URL.revokeObjectURL(item.previewUrl);
    const gone = new Set(snapshot.map(({ id }) => id));
    setItems((current) => current.filter(({ id }) => !gone.has(id)));
    setRows((current) => current.filter(({ id }) => !gone.has(id)));
    setPicker((value) => value + 1);
  }

  // Photographs kept on the device since an earlier visit. There is no file of theirs any more, only their small copy to show.
  function restore(photos: readonly { id: string; name: string; thumb: Blob }[]) {
    const found = photos.map(({ id, name, thumb }) => ({ id, file: new File([thumb], name, { type: thumb.type }), previewUrl: URL.createObjectURL(thumb) }));
    setItems((current) => [...found, ...current]);
  }

  const previews = attachRowStatus(items, rows).map((item) => ({
    id: item.id,
    name: item.file.name,
    previewUrl: item.previewUrl,
    status: item.status,
    error: item.error,
  }));

  return { items, rows, picker, previews, setRows, onFiles, remove, release, restore };
}

export type UploadQueue = ReturnType<typeof useUploadQueue>;
