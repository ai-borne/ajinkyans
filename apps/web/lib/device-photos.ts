import type { DevicePhoto } from "@ajinkyans/core";
import { browserDevicePhotos } from "./device-photos-web";

/**
 * The photographs kept on this device, so that one seen before opens at once. This is the one way the app reaches them: the
 * website's version is in lib/device-photos-web.ts, and an Android or iPhone app adds its own behind the same DevicePhotos shape,
 * because an iPhone app's screens cannot count on a service worker. Every version has to pass screen-test/device-photos-contract.ts.
 * A page for somebody signed out, which must stay light, clears them through lib/clear-device-photos.ts.
 */
export type DevicePhotos = {
  /** False where the device cannot do this at all. Every other call then does nothing. */
  supported: boolean;
  /** The member's switch, which belongs to the device: signing out does not change it. */
  isOn: () => boolean;
  turnOn: (memberId: string) => Promise<void>;
  turnOff: () => Promise<void>;
  /** Opens the store for a signed-in member, if the switch is on. Whatever another member left goes first. */
  openFor: (memberId: string) => Promise<void>;
  /** Loads a photograph and keeps it, if the store is open and the server marked it for this member. If the server says that it is not there, every copy goes. */
  save: (photo: DevicePhoto) => Promise<void>;
  /** The kept copy, or null. It never asks the server. */
  get: (photo: DevicePhoto) => Promise<Blob | null>;
  /** The photographs there is any copy of, the one kept last first. */
  ids: () => Promise<string[]>;
  /** Wipes every copy of these, in every size and version. */
  forget: (...photoIds: string[]) => Promise<void>;
  forgetAllBy: (uploaderId: string) => Promise<void>;
  used: () => Promise<KeptPhotos>;
  /** Removes every photograph, whoever they were kept for, and keeps nothing more until the store is opened again. */
  clear: () => Promise<void>;
  /** The same, for a member who is leaving: it never takes longer than SIGN_OUT_WAITS.device (lib/sign-out-wait.ts). */
  clearOnSignOut: () => Promise<void>;
};
/** A photograph kept in both sizes is one photograph. */
export type KeptPhotos = { photographs: number; bytes: number };

const doNothing = async () => undefined;

export const noDevicePhotos: DevicePhotos = {
  supported: false,
  isOn: () => false,
  turnOn: doNothing,
  turnOff: doNothing,
  openFor: doNothing,
  save: doNothing,
  get: async () => null,
  ids: async () => [],
  forget: doNothing,
  forgetAllBy: doNothing,
  used: async () => ({ photographs: 0, bytes: 0 }),
  clear: doNothing,
  clearOnSignOut: doNothing,
};

/** The store of the device this runs on. The one line an app changes. */
export const devicePhotos = (): DevicePhotos => browserDevicePhotos() ?? noDevicePhotos;
