"use client";

import { useDevicePhotosFor } from "@/view-models/use-device-photos-for";

// Draws nothing. It stands in the member frame, so the photographs kept on the device always belong to whoever is signed in.
export function DevicePhotosKeeper({ memberId }: { memberId: string | null }) {
  useDevicePhotosFor(memberId);
  return null;
}
