"use client";

import { createContext, useContext } from "react";

/** The way to the upload in the member layout (components/upload-host.tsx), for the screens and buttons that only knock on it. */
export type UploadDoor = {
  /** Shows the member their photographs, and the sheet once some are chosen. Only while their tap is being answered (lib/photo-source.ts). */
  choose: (batchYear: number | null) => void;
  /** Opens the sheet over whatever is on screen. A batch given here is filled in; without one it is the member's own. */
  open: (batchYear: number | null) => void;
  /** Whose photographs these are, and that member's own batch. Null while that is not known, and nothing kept on the device is then opened. */
  belongsTo: (memberId: string | null, passoutYear: number | null) => void;
  /** Ends every send there is, for a member who is leaving. */
  stop: () => void;
  /** Goes up whenever photographs have been added, so the list on screen can show them. */
  added: number;
};

const nothing = () => undefined;
const nowhere: UploadDoor = { choose: nothing, open: nothing, belongsTo: nothing, stop: nothing, added: 0 };

/** Outside the member layout there is no upload, and nothing to open or end. */
export const UploadDoorContext = createContext<UploadDoor>(nowhere);

export const useUploadDoor = () => useContext(UploadDoorContext);
