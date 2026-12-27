"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { addSelection, attachRowStatus, nextStamp, removeSelection } from "@/lib/upload-selection";
import { dropPhoto, freePictures, type UploadRow } from "./upload-queue";

/** `previewUrl` leads to the chosen file, and `copyUrl`, once there is one, to the small copy made of it (`copy`), for a phone that cannot draw the file. */
export type UploadItem = { id: string; file: File; previewUrl: string; copyUrl?: string; copy?: Blob };

const free = (url: string) => URL.revokeObjectURL(url);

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
  // The list as it is at this moment. The screen follows it, so an address made between two drawings is not missed when its photograph goes.
  const itemsRef = useRef<UploadItem[]>([]);
  // The next photograph number. It only grows, so a removed photograph's id is never given to a new one.
  const stampFloor = useRef(0);

  function change(next: UploadItem[]) {
    itemsRef.current = next;
    setItems(next);
  }

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) freePictures(item, free);
      // A photograph that is made ready after this gets no address.
      itemsRef.current = [];
    };
  }, []);

  function onFiles(list: FileList | File[]) {
    if (busyRef.current) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    const floor = stampFloor.current;
    const chosen = addSelection(itemsRef.current, incoming, floor);
    stampFloor.current = nextStamp(chosen, floor);
    const kept = new Set(chosen.map((item) => item.id));
    change([...itemsRef.current, ...chosen.slice(itemsRef.current.length).map((item) => ({ ...item, previewUrl: URL.createObjectURL(item.file) }))]);
    setRows((current) => current.filter((row) => kept.has(row.id)));
  }

  // Takes one photograph out and lets go of its addresses. Returns what is left, or null when a send has
  // already reached that photograph and nothing changed.
  function remove(id: string): { items: UploadItem[]; rows: UploadRow[] } | null {
    if (busyRef.current && !(removableWhileBusy?.(id) ?? false)) return null;
    const existed = itemsRef.current.some((item) => item.id === id);
    const remaining = dropPhoto(itemsRef.current, id, free);
    const remainingRows = removeSelection(rows, id);
    change(remaining);
    setRows(remainingRows);
    if (existed) onRemoved?.(id);
    return { items: remaining, rows: remainingRows };
  }

  // Lets go of photographs that are added. One that could not be stays, with its explanation. The list given may be older than an
  // address made since, so what is let go of is what they have now.
  function release(snapshot: readonly Pick<UploadItem, "id">[]) {
    const gone = new Set(snapshot.map(({ id }) => id));
    for (const item of itemsRef.current) if (gone.has(item.id)) freePictures(item, free);
    change(itemsRef.current.filter(({ id }) => !gone.has(id)));
    setRows((current) => current.filter(({ id }) => !gone.has(id)));
  }

  // Photographs kept on the device since an earlier visit. There is no file of theirs any more, only their small copy to show.
  function restore(photos: readonly { id: string; name: string; thumb: Blob }[]) {
    const found = photos.map(({ id, name, thumb }) => ({ id, file: new File([thumb], name, { type: thumb.type }), previewUrl: URL.createObjectURL(thumb) }));
    change([...found, ...itemsRef.current]);
  }

  // The small copy of a photograph is made. One made again takes the place of the first, the same one given again
  // changes nothing, and one taken out meanwhile stays out.
  function showCopy(id: string, thumb: Blob) {
    const item = itemsRef.current.find((one) => one.id === id);
    if (!item || item.copy === thumb) return;
    if (item.copyUrl) free(item.copyUrl);
    const copyUrl = URL.createObjectURL(thumb);
    change(itemsRef.current.map((one) => (one.id === id ? { ...one, copyUrl, copy: thumb } : one)));
  }

  const previews = attachRowStatus(items, rows).map((item) => ({
    id: item.id,
    name: item.file.name,
    previewUrl: item.previewUrl,
    copyUrl: item.copyUrl,
    status: item.status,
    error: item.error,
  }));

  return { items, rows, previews, setRows, onFiles, remove, release, restore, showCopy };
}

export type UploadQueue = ReturnType<typeof useUploadQueue>;
