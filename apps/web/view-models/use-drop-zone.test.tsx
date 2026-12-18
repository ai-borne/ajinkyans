import { act, renderHook } from "@testing-library/react";
import type { DragEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { photo } from "./upload-hook-fixtures";
import { strayDrop, useDropZone } from "./use-drop-zone";

function dragEvent(over: { files?: File[]; types?: string[]; inside?: boolean } = {}) {
  const files = over.files ?? [];
  return {
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    dataTransfer: { files, types: over.types ?? (files.length > 0 ? ["Files"] : []) },
    currentTarget: { contains: () => over.inside ?? false },
    relatedTarget: null,
  } as unknown as DragEvent<HTMLElement>;
}

describe("useDropZone", () => {
  it("lights up while files are dragged over, and stops when they leave", () => {
    const { result } = renderHook(() => useDropZone({ onFiles: vi.fn(), disabled: false }));
    expect(result.current.dragging).toBe(false);
    act(() => result.current.bind.onDragEnter(dragEvent({ files: [photo("a.jpg")] })));
    expect(result.current.dragging).toBe(true);
    act(() => result.current.bind.onDragLeave(dragEvent({ inside: false })));
    expect(result.current.dragging).toBe(false);
  });

  it("stays lit while the drag moves over something inside the zone", () => {
    const { result } = renderHook(() => useDropZone({ onFiles: vi.fn(), disabled: false }));
    act(() => result.current.bind.onDragEnter(dragEvent({ files: [photo("a.jpg")] })));
    act(() => result.current.bind.onDragLeave(dragEvent({ inside: true })));
    expect(result.current.dragging).toBe(true);
  });

  it("does not light up for a drag that carries no files, such as selected text", () => {
    const { result } = renderHook(() => useDropZone({ onFiles: vi.fn(), disabled: false }));
    act(() => result.current.bind.onDragEnter(dragEvent({ types: ["text/plain"] })));
    expect(result.current.dragging).toBe(false);
  });

  it("hands the dropped files on and keeps the browser from opening them", () => {
    const onFiles = vi.fn();
    const { result } = renderHook(() => useDropZone({ onFiles, disabled: false }));
    const files = [photo("a.jpg"), photo("b.jpg")];
    const event = dragEvent({ files });
    act(() => result.current.bind.onDragEnter(event));
    act(() => result.current.bind.onDrop(event));
    expect(onFiles).toHaveBeenCalledWith(files);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(result.current.dragging).toBe(false);
  });

  it("takes nothing while it is disabled, but still keeps the browser from opening the file", () => {
    const onFiles = vi.fn();
    const { result } = renderHook(() => useDropZone({ onFiles, disabled: true }));
    const event = dragEvent({ files: [photo("a.jpg")] });
    act(() => result.current.bind.onDragEnter(event));
    expect(result.current.dragging).toBe(false);
    act(() => result.current.bind.onDrop(event));
    expect(onFiles).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("offers a handler that swallows a stray drop elsewhere on the page without adding anything", () => {
    const event = dragEvent({ files: [photo("a.jpg")] });
    strayDrop.onDrop(event);
    strayDrop.onDragOver(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(2);
  });
});
