import { vi } from "vitest";
import type { DevicePhoto } from "@ajinkyans/core";
import type { DevicePhotos, KeptPhotos } from "@/lib/device-photos";

/** The photographs kept on a made-up device, for hook and screen tests: each call is a spy, and the switch really switches. */
export function fakeDevicePhotos({ on = true, supported = true, kept = { photographs: 0, bytes: 0 }, ids = [] }: { on?: boolean; supported?: boolean; kept?: KeptPhotos; ids?: readonly string[] } = {}) {
  const state = { on, kept };
  const empty = async () => void (state.kept = { photographs: 0, bytes: 0 });
  return {
    supported,
    isOn: vi.fn(() => state.on),
    turnOn: vi.fn(async (_memberId: string) => void (state.on = true)),
    turnOff: vi.fn(async () => {
      state.on = false;
      await empty();
    }),
    openFor: vi.fn(async (_memberId: string) => undefined),
    save: vi.fn(async (_photo: DevicePhoto) => undefined),
    get: vi.fn(async (_photo: DevicePhoto) => null),
    ids: vi.fn(async () => [...ids]),
    forget: vi.fn(async (..._photoIds: string[]) => undefined),
    forgetAllBy: vi.fn(async (_uploaderId: string) => undefined),
    used: vi.fn(async () => state.kept),
    clear: vi.fn(empty),
    clearOnSignOut: vi.fn<() => Promise<void>>(empty),
  } satisfies DevicePhotos;
}
