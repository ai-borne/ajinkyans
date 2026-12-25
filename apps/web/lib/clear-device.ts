import { devicePhotos } from "./device-photos";
import { uploadStore } from "./upload-store";

// Everything of a member's that is kept on the device: the photographs they have seen, and those of their own still to be sent. When a
// session ends, however it ends, both go. A page for somebody signed out does the same with lib/clear-device-photos.ts and
// lib/clear-unsent-photos.ts, to stay light.

export const clearDevice = async (): Promise<void> => void (await Promise.all([devicePhotos().clear(), uploadStore().clear()]));

/** The same, for a member who is leaving: it never takes longer than SIGN_OUT_WAITS_MS (lib/sign-out-wait.ts). */
export const clearDeviceOnSignOut = async (): Promise<void> => void (await Promise.all([devicePhotos().clearOnSignOut(), uploadStore().clearOnSignOut()]));
