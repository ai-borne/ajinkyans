import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import { axe } from "@/screen-test/axe";
import { fakeLine } from "@/screen-test/fake-line";
import { StatusRibbon } from "./status-ribbon";

let line = fakeLine();
vi.mock("@/lib/connection", async (original) => ({ ...(await original<object>()), deviceConnection: () => line.connection }));

beforeEach(() => void (line = fakeLine()));
afterEach(() => act(() => uploadStatus.tell(NOTHING_SENDING)));

const ribbon = () => screen.getByRole("status");

describe("the band under the header", () => {
  it("takes no room while all is well, and is there already for a screen reader to follow", () => {
    render(<StatusRibbon />);
    expect(ribbon()).toBeEmptyDOMElement();
  });

  it("says that the phone is offline, and goes when the line is back", () => {
    render(<StatusRibbon />);
    act(() => line.goOffline());
    expect(ribbon()).toHaveTextContent(copy.status.offline);
    act(() => line.comeBack());
    expect(ribbon()).toBeEmptyDOMElement();
  });

  it("says how many photographs wait, offline and between two tries", () => {
    render(<StatusRibbon />);
    act(() => uploadStatus.tell({ unsent: 2, waiting: true }));
    expect(ribbon()).toHaveTextContent(copy.status.waiting(2));
    act(() => line.goOffline());
    expect(ribbon()).toHaveTextContent(copy.status.offlineUnsent(2));
  });

  it("says nothing of an upload that is going well", () => {
    render(<StatusRibbon />);
    act(() => uploadStatus.tell({ unsent: 2, waiting: false }));
    expect(ribbon()).toBeEmptyDOMElement();
  });

  it("stops following the line and the upload when it goes", () => {
    const { unmount } = render(<StatusRibbon />);
    expect(line.watching()).toBe(1);
    unmount();
    expect(line.watching()).toBe(0);
  });

  it("has no accessibility violations", async () => {
    line.goOffline();
    const { container } = render(<StatusRibbon />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
