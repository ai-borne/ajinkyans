import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import { fakeUploadStore } from "@/screen-test/fake-upload-store";
import { useUnsentCount } from "./use-unsent-count";

let store = fakeUploadStore();
vi.mock("@/lib/upload-store", async (original) => ({ ...(await original<object>()), uploadStore: () => store }));

beforeEach(() => {
  store = fakeUploadStore(2);
  uploadStatus.tell(NOTHING_SENDING);
});

const open = () => renderHook(({ watching }) => useUnsentCount(watching), { initialProps: { watching: false } });

describe("useUnsentCount", () => {
  it("counts when asked, and says how many", async () => {
    const { result } = open();
    await act(async () => expect(await result.current.ask()).toBe(2));
    expect(result.current.count).toBe(2);
  });

  it("does not miss a photograph that was sent between the counting and the sheet that shows it", async () => {
    const { result, rerender } = open();
    await act(async () => void (await result.current.ask()));
    store.state.unsent = 1;
    uploadStatus.tell({ ...NOTHING_SENDING, unsent: 1, total: 2 });
    rerender({ watching: true });
    await waitFor(() => expect(result.current.count).toBe(1));
  });

  it("counts again as the upload gets on, only while somebody is looking", async () => {
    const { result, rerender } = open();
    rerender({ watching: true });
    await waitFor(() => expect(result.current.count).toBe(2));
    store.state.unsent = 1;
    act(() => uploadStatus.tell({ ...NOTHING_SENDING, unsent: 1, total: 2 }));
    await waitFor(() => expect(result.current.count).toBe(1));
    rerender({ watching: false });
    const counted = store.count.mock.calls.length;
    act(() => uploadStatus.tell(NOTHING_SENDING));
    expect(store.count).toHaveBeenCalledTimes(counted);
  });
});
