import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useUploadTransfer } from "./use-upload-transfer";

describe("useUploadTransfer", () => {
  it("starts with nothing sent and nothing locked", () => {
    const { result } = renderHook(() => useUploadTransfer());
    expect(result.current.state).toEqual({ sizes: {}, sent: {}, locked: [], waiting: [] });
    expect(result.current.isLocked("1:a.jpg")).toBe(false);
  });

  it("locks a photograph the moment its send begins, and records the size that is sent", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.begin("1:a.jpg", 500));
    expect(result.current.isLocked("1:a.jpg")).toBe(true);
    expect(result.current.state.locked).toEqual(["1:a.jpg"]);
    expect(result.current.state.sizes).toEqual({ "1:a.jpg": 500 });
    expect(result.current.state.sent).toEqual({ "1:a.jpg": 0 });
  });

  it("records the bytes sent, never more than the size of the photograph", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.begin("1:a.jpg", 500));
    act(() => result.current.report("1:a.jpg", 200));
    expect(result.current.state.sent["1:a.jpg"]).toBe(200);
    act(() => result.current.report("1:a.jpg", 9000));
    expect(result.current.state.sent["1:a.jpg"]).toBe(500);
  });

  it("ignores a report for a photograph whose send never began", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.report("1:a.jpg", 100));
    expect(result.current.state.sent).toEqual({});
  });

  it("does not re-render when the same number is reported again", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useUploadTransfer();
    });
    act(() => result.current.begin("1:a.jpg", 500));
    act(() => result.current.report("1:a.jpg", 200));
    const before = renders;
    act(() => result.current.report("1:a.jpg", 200));
    expect(renders).toBe(before);
  });

  it("opens every lock at the end of an attempt, and keeps the sizes and bytes so a retry carries on from them", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.begin("1:a.jpg", 500));
    act(() => result.current.report("1:a.jpg", 500));
    act(() => result.current.markRemoved("2:b.jpg"));
    act(() => result.current.endAttempt());
    expect(result.current.state.locked).toEqual([]);
    expect(result.current.isLocked("1:a.jpg")).toBe(false);
    expect(result.current.state.sizes).toEqual({ "1:a.jpg": 500 });
    expect(result.current.state.sent).toEqual({ "1:a.jpg": 500 });
    expect(result.current.wasRemoved("2:b.jpg")).toBe(false);
  });

  it("starts the bytes of a photograph that waits to be tried again from nothing, and keeps it locked", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.begin("1:a.jpg", 500));
    act(() => result.current.report("1:a.jpg", 300));
    act(() => result.current.wait("1:a.jpg"));
    expect(result.current.state).toEqual({ sizes: { "1:a.jpg": 500 }, sent: { "1:a.jpg": 0 }, locked: ["1:a.jpg"], waiting: ["1:a.jpg"] });
    act(() => result.current.begin("1:a.jpg", 500));
    expect(result.current.state.waiting).toEqual([]);
  });

  it("has nothing waiting once the attempt is over, or the photograph is taken out", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.wait("1:a.jpg"));
    act(() => result.current.wait("2:b.jpg"));
    act(() => result.current.forget("1:a.jpg"));
    expect(result.current.state.waiting).toEqual(["2:b.jpg"]);
    act(() => result.current.endAttempt());
    expect(result.current.state.waiting).toEqual([]);
  });

  it("remembers a photograph removed during a send, so the send skips it", () => {
    const { result } = renderHook(() => useUploadTransfer());
    expect(result.current.wasRemoved("2:b.jpg")).toBe(false);
    act(() => result.current.markRemoved("2:b.jpg"));
    expect(result.current.wasRemoved("2:b.jpg")).toBe(true);
    expect(result.current.wasRemoved("1:a.jpg")).toBe(false);
  });

  it("forgets one photograph everywhere and leaves the others alone", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.begin("1:a.jpg", 500));
    act(() => result.current.begin("2:b.jpg", 800));
    act(() => result.current.forget("1:a.jpg"));
    expect(result.current.state).toEqual({ sizes: { "2:b.jpg": 800 }, sent: { "2:b.jpg": 0 }, locked: ["2:b.jpg"], waiting: [] });
    expect(result.current.isLocked("1:a.jpg")).toBe(false);
  });

  it("clears everything when the batch is finished", () => {
    const { result } = renderHook(() => useUploadTransfer());
    act(() => result.current.begin("1:a.jpg", 500));
    act(() => result.current.markRemoved("2:b.jpg"));
    act(() => result.current.clear());
    expect(result.current.state).toEqual({ sizes: {}, sent: {}, locked: [], waiting: [] });
    expect(result.current.wasRemoved("2:b.jpg")).toBe(false);
  });
});
