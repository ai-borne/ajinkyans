import type { PhotoCopies } from "@ajinkyans/core";
import { browserUploadStore } from "./upload-store-web";
import type { UploadDetails } from "./upload-form-data";
import type { PostFields } from "./upload-plan";

/**
 * The member's photographs that are still to be sent, kept on this device so that closing the app does not lose them. Only the smaller
 * copies are kept, never the chosen file: the location and the camera's details are gone before anything is written down.
 *
 * It keeps and it hands back. It sends nothing itself, and neither does the service worker: an open page does that, each time with a
 * fresh bot check (view-models/use-upload-submit.ts). The website's version is in lib/upload-store-web.ts, and an Android or iPhone app
 * adds its own behind the same shape. Every version has to pass screen-test/upload-store-contract.ts.
 * A page for somebody signed out, which must stay light, clears it through lib/clear-unsent-photos.ts.
 */
export type UploadStore = {
  /**
   * Opens the store for a signed-in member. Whatever another member left goes first, and whatever is older than UNSENT_PHOTO_DAYS. Gives
   * back what no other open page is sending, in the order it was chosen. From now on this page is the one that sends those.
   */
  openFor: (memberId: string) => Promise<UnsentPhoto[]>;
  /** Keeps a photograph this page is sending. False if it is not kept: no room, or the store is not open for that member. */
  keep: (photo: UnsentPhoto, copies: PhotoCopies<Blob>) => Promise<boolean>;
  /** The member changed the words before trying again. How long it is kept does not start afresh. */
  reword: (photo: Pick<UnsentPhoto, "id" | "details" | "post">) => Promise<void>;
  /** What is sent for one, or null if it is no longer here. */
  copies: (id: string) => Promise<PhotoCopies<Blob> | null>;
  /** How many there are, whichever page is sending them. It never takes longer than SIGN_OUT_WAITS.device (lib/sign-out-wait.ts). */
  count: () => Promise<number>;
  /** It was sent, or taken out. */
  forget: (id: string) => Promise<void>;
  /** This page sends no more. The next one that opens the store may. */
  letGo: () => Promise<void>;
  /** Removes everything, whoever it was kept for, and keeps nothing more until the store is opened again. */
  clear: () => Promise<void>;
  /** The same, for a member who is leaving: it never takes longer than SIGN_OUT_WAITS.device. */
  clearOnSignOut: () => Promise<void>;
};

export type UnsentPhoto = {
  /** Its upload key, which the server saves only once. */
  id: string;
  memberId: string;
  name: string;
  details: UploadDetails;
  post: PostFields;
  captureDay: string | null;
  /** The smallest copy, to show it by. */
  thumb: Blob;
};

const doNothing = async () => undefined;

/** For a device that cannot do this. Photographs are then sent while the page is open, as they always were. */
export const noUploadStore: UploadStore = {
  openFor: async () => [],
  keep: async () => false,
  reword: doNothing,
  copies: async () => null,
  count: async () => 0,
  forget: doNothing,
  letGo: doNothing,
  clear: doNothing,
  clearOnSignOut: doNothing,
};

/** The store of the device this runs on. The one line an app changes. */
export const uploadStore = (): UploadStore => browserUploadStore() ?? noUploadStore;
