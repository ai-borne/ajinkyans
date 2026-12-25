"use client";

import { createContext, useContext } from "react";

/** The way to the upload in the member layout (components/upload-host.tsx), for the screens and buttons that only knock on it. */
export type UploadDoor = {
  /** Opens the sheet over whatever is on screen, with a batch filled in if there is one. */
  open: (batchYear: number | null) => void;
  /** Whose photographs these are. Null while that is not known, and nothing kept on the device is then opened. */
  belongsTo: (memberId: string | null) => void;
  /** Ends every send there is, for a member who is leaving. */
  stop: () => void;
  /** Goes up whenever photographs have been added, so the list on screen can show them. */
  added: number;
};

const nowhere: UploadDoor = { open: () => undefined, belongsTo: () => undefined, stop: () => undefined, added: 0 };

/** Outside the member layout there is no upload, and nothing to open or end. */
export const UploadDoorContext = createContext<UploadDoor>(nowhere);

export const useUploadDoor = () => useContext(UploadDoorContext);
