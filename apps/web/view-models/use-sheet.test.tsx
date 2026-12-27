import { act, renderHook, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHEET_HISTORY_KEY, isSheetState, useSheet } from "./use-sheet";

let opener: HTMLButtonElement;
let dialog: HTMLDivElement;

beforeEach(() => {
  window.history.replaceState(null, "");
  opener = document.createElement("button");
  dialog = document.createElement("div");
  dialog.tabIndex = -1;
  dialog.innerHTML = "<button>first</button><button>last</button>";
  document.body.appendChild(opener);
  document.body.appendChild(dialog);
  opener.focus();
});

afterEach(() => {
  opener.remove();
  dialog.remove();
  document.body.style.overflow = "";
});

function sheet(initiallyOpen = false) {
  const hook = renderHook(() => useSheet({ initiallyOpen }));
  hook.result.current.dialogRef.current = dialog;
  return hook;
}

describe("useSheet", () => {
  it("opens and closes", async () => {
    const { result } = sheet();
    expect(result.current.open).toBe(false);
    act(() => result.current.show());
    expect(result.current.open).toBe(true);
    act(() => result.current.close());
    await waitFor(() => expect(result.current.open).toBe(false));
  });

  it("closes on a press that comes the moment it is drawn, before anything else has run", async () => {
    const { result } = renderHook(() => {
      const drawn = useSheet();
      const { open, close } = drawn;
      useLayoutEffect(() => {
        if (open) close();
      }, [open, close]);
      return drawn;
    });
    act(() => result.current.show());
    await waitFor(() => expect(result.current.open).toBe(false));
  });

  it("closes on Escape", async () => {
    const { result } = sheet();
    act(() => result.current.show());
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => {
      document.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(result.current.open).toBe(false));
  });

  it("adds one history entry that holds only a marker, and the back button closes the sheet once", async () => {
    const { result } = sheet();
    const push = vi.spyOn(window.history, "pushState");
    act(() => result.current.show());
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.history.state).toEqual({ [SHEET_HISTORY_KEY]: true });
    act(() => window.history.back());
    await waitFor(() => expect(result.current.open).toBe(false));
    expect(isSheetState(window.history.state)).toBe(false);
    // Closing again must not step back a second time, out of the page.
    const back = vi.spyOn(window.history, "back");
    act(() => result.current.close());
    expect(back).not.toHaveBeenCalled();
    expect(result.current.open).toBe(false);
  });

  it("closes through history when it put the entry there, so Escape and back leave the same place", async () => {
    const { result } = sheet();
    act(() => result.current.show());
    act(() => result.current.close());
    await waitFor(() => expect(result.current.open).toBe(false));
    expect(isSheetState(window.history.state)).toBe(false);
  });

  it("can start open, from an address that asks for it, and still closes with back", async () => {
    const { result } = sheet(true);
    expect(result.current.open).toBe(true);
    await waitFor(() => expect(isSheetState(window.history.state)).toBe(true));
    act(() => window.history.back());
    await waitFor(() => expect(result.current.open).toBe(false));
  });

  it("moves the focus into the sheet, keeps the page still behind it, and gives the focus back to the opener", async () => {
    const { result } = sheet();
    act(() => result.current.show());
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.body.style.overflow).toBe("hidden");
    act(() => result.current.close());
    await waitFor(() => expect(opener).toHaveFocus());
    expect(document.body.style.overflow).toBe("");
  });

  it("keeps Tab and Shift+Tab inside the sheet", async () => {
    const { result } = sheet();
    act(() => result.current.show());
    const [first, last] = [...dialog.querySelectorAll("button")] as [HTMLButtonElement, HTMLButtonElement];
    await waitFor(() => expect(first).toHaveFocus());
    last.focus();
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    act(() => {
      document.dispatchEvent(tab);
    });
    expect(tab.defaultPrevented).toBe(true);
    expect(first).toHaveFocus();
    const back = new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true });
    act(() => {
      document.dispatchEvent(back);
    });
    expect(last).toHaveFocus();
  });

  it("reads only its own marker from history", () => {
    expect(isSheetState({ [SHEET_HISTORY_KEY]: true })).toBe(true);
    for (const state of [null, undefined, "sheet", [], {}, { [SHEET_HISTORY_KEY]: "yes" }, { lightbox: "id" }]) {
      expect(isSheetState(state)).toBe(false);
    }
  });
});
