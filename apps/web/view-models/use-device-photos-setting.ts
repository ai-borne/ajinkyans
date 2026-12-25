"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { DEVICE_PHOTO_DAYS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { devicePhotos, type KeptPhotos } from "@/lib/device-photos";

const words = copy.settings.devicePhotos;
const BYTES_IN_MB = 1024 * 1024;

// The device's own storage is the one source of truth for the switch. It changes only by the member's hand here, and this
// screen draws again when it does, so there is nothing to listen to. The server cannot know, and draws it on.
const neverChanges = () => () => undefined;
const onTheServer = () => true;

function statusOf(supported: boolean, kept: KeptPhotos | null): string {
  if (!supported) return words.unsupported;
  if (!kept) return words.checking;
  return kept.photographs === 0 ? words.none : words.used(kept.photographs, Math.round(kept.bytes / BYTES_IN_MB));
}

/** Settings' "Photos on this device": what is kept, the switch, and removing it all. What it says is counted again after each. */
export function useDevicePhotosSetting(memberId: string) {
  const supported = useSyncExternalStore(neverChanges, () => devicePhotos().supported, onTheServer);
  const on = useSyncExternalStore(neverChanges, () => devicePhotos().isOn(), onTheServer);
  const [kept, setKept] = useState<KeptPhotos | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let left = false;
    void devicePhotos()
      .used()
      .then((now) => {
        if (!left) setKept(now);
      });
    return () => {
      left = true;
    };
  }, []);

  const change = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    await work();
    setKept(await devicePhotos().used());
    setBusy(false);
  }, []);

  return {
    lede: words.lede(DEVICE_PHOTO_DAYS),
    status: statusOf(supported, kept),
    on,
    canSwitch: supported && !busy,
    canRemove: supported && !busy && kept != null && kept.photographs > 0,
    setOn: (next: boolean) => change(() => (next ? devicePhotos().turnOn(memberId) : devicePhotos().turnOff())),
    // Wiping also closes the store, so it is opened again for what the member sees next.
    removeAll: () =>
      change(async () => {
        await devicePhotos().clear();
        await devicePhotos().openFor(memberId);
      }),
  };
}
