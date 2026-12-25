import { vi } from "vitest";
import { noUploadStore, type UploadStore } from "@/lib/upload-store";

/** The photographs still to be sent on a made-up device, as spies, for screens that only count or clear them. */
export function fakeUploadStore(unsent = 0) {
  const state = { unsent };
  const empty = async () => void (state.unsent = 0);
  return {
    ...noUploadStore,
    state,
    count: vi.fn(async () => state.unsent),
    clear: vi.fn(empty),
    clearOnSignOut: vi.fn<() => Promise<void>>(empty),
  } satisfies UploadStore & { state: object };
}
