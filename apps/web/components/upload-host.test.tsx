import { add, band, batchLine, chooser, closeSheet, dialog, goTo, openApp, OWN_BATCH, pick, post, pressAdd, theSheet, told, widgets, world } from "@/screen-test/upload-app";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import { axe } from "@/screen-test/axe";

// The + button, the sheet and the band, as a member uses them.

describe("the + button", () => {
  it("opens the photographs in the same tap, with no sheet until some are chosen", async () => {
    const { user } = openApp();
    await pressAdd(user);
    expect(chooser()).not.toBeNull();
    expect(theSheet()).not.toBeInTheDocument();
    await pick(user, ["a.jpg", "b.jpg"]);
    await waitFor(() => expect(dialog().querySelectorAll("li img")).toHaveLength(2));
    expect(chooser()).toBeNull();
  });

  it("opens nothing for a member who closes the photographs again", async () => {
    const { user } = openApp();
    await pressAdd(user);
    fireEvent(chooser()!, new Event("cancel"));
    await waitFor(() => expect(chooser()).toBeNull());
    expect(theSheet()).not.toBeInTheDocument();
  });

  it("opens nothing for files that are not photographs, and says so", async () => {
    const { user } = openApp();
    await pressAdd(user);
    fireEvent.change(chooser()!, { target: { files: [new File(["x"], "notes.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(told.error).toHaveBeenCalledWith(copy.upload.skipped(1)));
    expect(theSheet()).not.toBeInTheDocument();
  });

  // The upload takes no new photographs while it is sending, so choosing some then would lose them without a word.
  it("shows the upload instead while one is going on", async () => {
    world.env.hold();
    const { user } = openApp();
    await add(user, ["a.jpg"]);
    await post(user, 1);
    await pressAdd(user);
    expect(chooser()).toBeNull();
    expect(within(dialog()).getByRole("button", { name: copy.upload.busy })).toBeDisabled();
  });
});

describe("a way in that comes from a page's address", () => {
  it("has a button for the photographs, for the browser opens them only at a tap", async () => {
    const { user } = openApp();
    act(() => goTo("/me?add"));
    expect(chooser()).toBeNull();
    await user.click(within(dialog()).getByRole("button", { name: copy.upload.pick }));
    await pick(user, ["a.jpg"]);
    await waitFor(() => expect(dialog().querySelectorAll("li img")).toHaveLength(1));
    expect(within(dialog()).queryByRole("button", { name: copy.upload.pick })).not.toBeInTheDocument();
  });
});

describe("the batch", () => {
  it("is the member's own on the Feed and Me", async () => {
    const { user } = openApp();
    for (const path of ["/archive", "/me"]) {
      act(() => goTo(path));
      expect((await add(user, ["a.jpg"])).getByText(batchLine(OWN_BATCH))).toBeInTheDocument();
      await closeSheet(user);
    }
  });

  it("is the page's on a Batch page, and is what is sent", async () => {
    const { user } = openApp();
    act(() => goTo("/batch/2001"));
    expect((await add(user, ["a.jpg"])).getByText(batchLine(2001))).toBeInTheDocument();
    await post(user, 1);
    await waitFor(() => expect(world.env.sent.map(({ batchYear }) => batchYear)).toEqual(["2001"]));
  });
});

describe("the upload, over whatever page is open", () => {
  it("closes the sheet at Post, goes on while the member changes tabs, and the band says how far it is", async () => {
    world.env.hold();
    const { user } = openApp();
    await add(user, ["a.jpg", "b.jpg", "c.jpg"]);
    await post(user, 3);
    expect(band()).toHaveTextContent(copy.status.adding(1, 3));
    await waitFor(() => expect(world.env.sent).toHaveLength(2));
    act(() => goTo("/settings"));
    expect(screen.queryByRole("link", { name: copy.profile.addPhotograph })).not.toBeInTheDocument();
    world.env.release();
    await waitFor(() => expect(world.env.saved().sort()).toEqual(["a.jpg", "b.jpg", "c.jpg"]));
    await waitFor(() => expect(told.success.mock.calls.map(([words]) => words)).toEqual([copy.upload.addedManyArchive(3)]));
    expect(band()).toBeEmptyDOMElement();
  });

  it("shows the same upload when the sheet is opened again, with the words that were typed", async () => {
    world.env.hold();
    const { user } = openApp();
    let sheet = await add(user, ["a.jpg"]);
    await user.type(sheet.getByRole("textbox", { name: copy.upload.note }), "By the well");
    await user.click(sheet.getByRole("button", { name: copy.upload.changeBatch }));
    await user.clear(sheet.getByRole("textbox", { name: copy.upload.batch }));
    await user.type(sheet.getByRole("textbox", { name: copy.upload.batch }), "1998");
    await post(user, 1);
    act(() => goTo("/batch/2001"));
    await pressAdd(user);
    sheet = within(dialog());
    expect(sheet.getAllByRole("listitem")).toHaveLength(1);
    expect(sheet.getByText(batchLine(1998))).toBeInTheDocument();
    expect(sheet.getByRole("textbox", { name: copy.upload.note })).toHaveValue("By the well");
  });

  it("closes the sheet when a link in it leads to another page", async () => {
    const { user } = openApp();
    await add(user, ["a.jpg"]);
    act(() => goTo("/photo/abc"));
    expect(theSheet()).not.toBeInTheDocument();
  });

  it("opens over a page whose address asks for it, though the member came there from another one", async () => {
    openApp();
    act(() => goTo("/me?add"));
    expect(dialog()).toBeInTheDocument();
  });

  it("says that it is done in the sheet if the member has opened that again, and takes them to the top of the Feed they are on", async () => {
    world.env.hold();
    const { user } = openApp();
    await add(user, ["a.jpg", "b.jpg"]);
    await post(user, 2);
    await pressAdd(user);
    world.env.release();
    const link = await within(dialog()).findByRole("link", { name: copy.upload.viewArchive });
    expect(told.success).not.toHaveBeenCalled();
    expect(screen.getByText("1", { selector: "output" })).toBeInTheDocument();
    await user.click(link);
    await waitFor(() => expect(theSheet()).not.toBeInTheDocument());
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 })));
    expect(screen.getByText("2", { selector: "output" })).toBeInTheDocument();
  });

  it("leads back to the photographs that were not sent, from any tab", async () => {
    world.failNames = ["a.jpg"];
    const { user } = openApp();
    await add(user, ["a.jpg"]);
    await post(user, 1);
    act(() => goTo("/settings"));
    await waitFor(() => expect(band()).toHaveTextContent(copy.status.notSent(1)));
    expect(told.error).toHaveBeenCalledWith(copy.upload.notAdded(1));
    await user.click(within(band()).getByRole("button", { name: copy.status.show }));
    world.failNames = [];
    await user.click(within(dialog()).getByRole("button", { name: copy.upload.retry(1) }));
    await waitFor(() => expect(world.env.saved()).toEqual(["a.jpg"]));
  });

  // Nothing can be tried again, so without the band the reason would stay behind a closed sheet.
  it("leads back to the reason a photograph could not be added, and lets go of it once that was seen", async () => {
    vi.mocked(resizePhoto).mockRejectedValue(new Error("cannot be opened"));
    const { user } = openApp();
    await add(user, ["a.jpg"]);
    await post(user, 1);
    await waitFor(() => expect(band()).toHaveTextContent(copy.upload.leftOut(1)));
    await user.click(within(band()).getByRole("button", { name: copy.status.show }));
    expect(within(dialog()).getByText(copy.upload.problem(1, copy.upload.unreadable))).toBeInTheDocument();
    await closeSheet(user);
    expect(band()).toBeEmptyDOMElement();
  });
});

describe("Cloudflare's bot check", () => {
  it("is not on any page until a photograph is chosen, and then outside the sheet, so closing that does not end it", async () => {
    const { user, container } = openApp();
    await pressAdd(user);
    expect(widgets).toHaveLength(0);
    await pick(user, ["a.jpg"]);
    await screen.findByRole("dialog");
    await waitFor(() => expect(container.querySelectorAll("[data-check]").length).toBeGreaterThan(0));
    expect(dialog().querySelector("[data-check]")).toBeNull();
    // One place between them, so whichever has something to ask, it is asked there.
    expect(new Set([...container.querySelectorAll("[data-check]")].map((check) => check.parentElement)).size).toBe(1);
    for (const { action, execution, appearance, keepTrying } of widgets) expect([action, execution, appearance, keepTrying]).toEqual(["upload", "execute", "interaction-only", true]);
  });

  it("closes the sheet when it has something to ask, so that it can be reached", async () => {
    world.env.hold();
    const { user } = openApp();
    await add(user, ["a.jpg"]);
    await post(user, 1);
    await pressAdd(user);
    act(() => (widgets.at(-1)!.onAsking as () => void)());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(band()).toHaveTextContent(copy.status.adding(1, 1));
  });
});

describe("the Post button in the sheet", () => {
  it("stays in view under what scrolls, and sends the form", async () => {
    openApp();
    act(() => goTo("/me?add"));
    const button = within(dialog()).getByRole("button", { name: copy.upload.submit(0) });
    expect(button.closest("[data-sheet-body]")).toBeNull();
    expect(button).toHaveAttribute("form", dialog().querySelector("form")!.id);
    expect(button).toBeDisabled();
  });

  it("is in a sheet that passes the accessibility check", async () => {
    const { user, container } = openApp();
    await add(user, ["a.jpg"]);
    expect(await axe(container)).toHaveNoViolations();
  });
});
