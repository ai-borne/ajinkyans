import { address, add, closeSheet, goTo, openApp, OWN_BATCH, post, told, world, type User } from "@/screen-test/upload-app";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { holdPage } from "@/lib/page-hold";
import { axe } from "@/screen-test/axe";
import { tellUploadNews } from "./upload-news";

// What a member is told once the sheet is closed, and before anything is sent.

describe("the message at the end, with the sheet closed", () => {
  /** What is in it, drawn as the toast would draw it. */
  const message = () => {
    const [words, { action }] = told.success.mock.calls.at(-1)! as [string, { action: ReactNode }];
    const { container } = render(<div>{action}</div>);
    return { words, ways: container.firstElementChild!.firstElementChild, ...within(container) };
  };
  const finished = async (user: User, names: string[]) => {
    await add(user, names);
    await post(user, names.length);
    await waitFor(() => expect(told.success).toHaveBeenCalledTimes(1));
    return message();
  };

  it("has View, which leads to what was added, wherever the member is by then", async () => {
    const { user } = openApp();
    const done = await finished(user, ["a.jpg"]);
    expect(done.words).toBe(copy.upload.added);
    // The new photograph is at the top of the Feed, and the message would lie over it there.
    expect(told.success.mock.calls[0]![1]).toMatchObject({ position: "bottom-center" });
    expect(done.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([copy.upload.view, copy.share.button]);
    expect(done.ways, "beside the words").toHaveAttribute("data-ways", "beside");
    act(() => goTo("/settings"));
    await user.click(done.getByRole("button", { name: copy.upload.view }));
    expect(address.push.mock.calls).toEqual([["/photo/saved-a.jpg"]]);
    expect(told.dismiss).toHaveBeenCalledWith("the message");
  });

  it("shows the newest photographs to a member who is on the Feed already", async () => {
    const { user } = openApp();
    const done = await finished(user, ["a.jpg", "b.jpg"]);
    await user.click(done.getByRole("button", { name: copy.upload.view }));
    expect(address.push).not.toHaveBeenCalled();
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    expect(screen.getByText("2", { selector: "output" })).toBeInTheDocument();
  });

  it("has Tell your batch, which opens WhatsApp with the batch's link", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const { user } = openApp();
    const done = await finished(user, ["a.jpg"]);
    await user.click(done.getByRole("button", { name: copy.share.button }));
    expect(opened).toHaveBeenCalledWith(expect.stringContaining(encodeURIComponent(`/batch/${OWN_BATCH}`)), "_blank", "noopener,noreferrer");
  });

  it("never offers to tell the batch of a photograph that waits for an admin", async () => {
    const { user } = openApp();
    const done = await finished(user, ["held.jpg"]);
    expect(done.words).toBe(copy.upload.news.held);
    expect(done.getByRole("button", { name: copy.upload.view })).toBeInTheDocument();
    expect(done.queryByRole("button", { name: copy.share.button })).not.toBeInTheDocument();
  });

  it("puts its buttons under the words when there are several sentences and two buttons, or the words would stand in a narrow column", async () => {
    const { user } = openApp();
    const done = await finished(user, ["a.jpg", "held.jpg"]);
    expect(done.words).toBe(`${copy.upload.added}. ${copy.upload.news.heldToo(1)}`);
    expect(done.getAllByRole("button")).toHaveLength(2);
    expect(done.ways).toHaveAttribute("data-ways", "under");
  });

  it("has no buttons where there is nothing to see and nothing to tell", () => {
    tellUploadNews({ sentences: [copy.upload.leftOut(1)], onView: null, onTell: null });
    expect(told.success.mock.calls).toEqual([[copy.upload.leftOut(1), expect.not.objectContaining({ action: expect.anything() })]]);
  });

  it("can be used with a screen reader and has room for a finger on each button", async () => {
    const { user } = openApp();
    const done = await finished(user, ["a.jpg"]);
    for (const button of done.getAllByRole("button")) expect(button).toHaveClass("touch-target");
    expect(await axe(done.ways!)).toHaveNoViolations();
  });
});

// At the bottom it would lie over Save in Settings, Post in the sheet, and whatever a window or another page has there.
describe("the message at the end goes away by itself", () => {
  const shown = async () => {
    const { user } = openApp();
    await add(user, ["a.jpg"]);
    await post(user, 1);
    await waitFor(() => expect(told.success).toHaveBeenCalledTimes(1));
    expect(told.dismiss).not.toHaveBeenCalled();
    return user;
  };

  it("when the member goes to another page", async () => {
    await shown();
    act(() => goTo("/settings"));
    expect(told.dismiss.mock.calls).toEqual([["the message"]]);
  });

  it("when the upload window opens", async () => {
    const user = await shown();
    await add(user, ["b.jpg"]);
    expect(told.dismiss.mock.calls).toEqual([["the message"]]);
  });

  it("when anything else opens over the page, such as the photo viewer", async () => {
    await shown();
    const letGo = holdPage();
    expect(told.dismiss.mock.calls).toEqual([["the message"]]);
    letGo();
  });

  it("but not while the member stays where they are", async () => {
    const user = await shown();
    await user.click(screen.getByRole("main"));
    expect(told.dismiss).not.toHaveBeenCalled();
  });
});

describe("the message at the end, with something else open over the page", () => {
  it("comes at the top, clear of what is at the bottom there", async () => {
    world.env.hold();
    const { user } = openApp();
    await add(user, ["a.jpg"]);
    await post(user, 1);
    const letGo = holdPage();
    world.env.release();
    await waitFor(() => expect(told.success).toHaveBeenCalledTimes(1));
    expect(told.success.mock.calls[0]![1]).not.toHaveProperty("position");
    letGo();
  });
});

describe("how photographs are kept", () => {
  it("is told in full until the first upload from this device, and in one line after that, always with the way to the rest", async () => {
    const { user } = openApp();
    let sheet = await add(user, ["a.jpg"]);
    expect(sheet.getByText(copy.upload.privacy)).toBeInTheDocument();
    await closeSheet(user);
    sheet = await add(user, ["a.jpg"]);
    expect(sheet.getByText(copy.upload.privacy), "nothing was sent yet").toBeInTheDocument();
    await post(user, 1);
    await waitFor(() => expect(told.success).toHaveBeenCalled());
    sheet = await add(user, ["b.jpg"]);
    expect(sheet.queryByText(copy.upload.privacy)).not.toBeInTheDocument();
    expect(sheet.getByText(copy.upload.privacyShort)).toBeInTheDocument();
    // In a tab of its own: leaving the page would lose the photographs that were just chosen.
    const link = sheet.getByRole("link", { name: copy.upload.privacyLink });
    expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual(["/privacy", "_blank"]);
  });
});
