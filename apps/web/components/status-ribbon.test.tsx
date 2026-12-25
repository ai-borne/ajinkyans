import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { NOTHING_SENDING, type UploadStatus, uploadStatus } from "@/lib/upload-status";
import { axe } from "@/screen-test/axe";
import { fakeLine } from "@/screen-test/fake-line";
import { fakeUploadDoor } from "@/screen-test/fake-upload-door";
import { StatusRibbon } from "./status-ribbon";

let line = fakeLine();
vi.mock("@/lib/connection", async (original) => ({ ...(await original<object>()), deviceConnection: () => line.connection }));

beforeEach(() => void (line = fakeLine()));
afterEach(() => act(() => uploadStatus.tell(NOTHING_SENDING)));

const tell = (over: Partial<UploadStatus>) => act(() => uploadStatus.tell({ ...NOTHING_SENDING, ...over }));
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
    tell({ unsent: 2, total: 2, waiting: true });
    expect(ribbon()).toHaveTextContent(copy.status.waiting(2));
    act(() => line.goOffline());
    expect(ribbon()).toHaveTextContent(copy.status.offlineUnsent(2));
  });

  it("counts through an upload that is going well, on whichever tab the member is, and asks nothing of them", () => {
    render(<StatusRibbon />);
    tell({ unsent: 2, total: 3, kept: true });
    expect(ribbon()).toHaveTextContent(copy.status.adding(2, 3));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    tell({});
    expect(ribbon()).toBeEmptyDOMElement();
  });

  it("has a button to the photographs that are not sent, where they can be tried again", async () => {
    const { door, Door } = fakeUploadDoor();
    render(<StatusRibbon />, { wrapper: Door });
    tell({ stopped: 2 });
    expect(ribbon()).toHaveTextContent(copy.status.notSent(2));
    await userEvent.setup().click(screen.getByRole("button", { name: copy.status.show }));
    expect(door.open).toHaveBeenCalledTimes(1);
  });

  // The sheet closed when they were posted, so nothing else says why one was left out.
  it("has the same button to the reason a photograph could not be added", async () => {
    const { door, Door } = fakeUploadDoor();
    render(<StatusRibbon />, { wrapper: Door });
    tell({ refused: 1 });
    expect(ribbon()).toHaveTextContent(copy.upload.leftOut(1));
    await userEvent.setup().click(screen.getByRole("button", { name: copy.status.show }));
    expect(door.open).toHaveBeenCalledTimes(1);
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
