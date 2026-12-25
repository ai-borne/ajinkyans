import type { ReactNode } from "react";
import { vi } from "vitest";
import { UploadDoorContext, type UploadDoor } from "@/components/upload-door";

/** The way to the upload that the member layout hands down, as spies, for screens that only knock on it. */
export function fakeUploadDoor({ added = 0 }: Partial<Pick<UploadDoor, "added">> = {}) {
  const door = { choose: vi.fn<UploadDoor["choose"]>(), open: vi.fn<UploadDoor["open"]>(), belongsTo: vi.fn<UploadDoor["belongsTo"]>(), stop: vi.fn<UploadDoor["stop"]>(), added };
  const Door = ({ children }: { children: ReactNode }) => <UploadDoorContext.Provider value={door}>{children}</UploadDoorContext.Provider>;
  return { door, Door };
}
