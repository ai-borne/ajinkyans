"use client";

import { useDevicePhotosFor } from "@/view-models/use-device-photos-for";
import { useKeptPhotosCheck } from "@/view-models/use-kept-photos-check";

// Draws nothing. It stands in the member frame, so the photographs kept on the device always belong to whoever is signed in,
// and are only ones that this member may still see.
export function DevicePhotosKeeper({ memberId }: { memberId: string | null }) {
  useDevicePhotosFor(memberId);
  useKeptPhotosCheck(memberId);
  return null;
}
