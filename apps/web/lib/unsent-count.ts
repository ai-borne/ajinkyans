import { uploadStatus } from "./upload-status";
import { uploadStore } from "./upload-store";

/**
 * How many of the member's photographs are not sent yet, for a member who is about to leave: those this page is sending or waits to send,
 * and those kept on the device, which another open page may be sending. Most are both, so the larger number is the one to say.
 */
export async function countUnsent(): Promise<number> {
  const kept = await uploadStore().count();
  const { unsent, stopped } = uploadStatus.now();
  return Math.max(kept, unsent + stopped);
}
