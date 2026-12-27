import { address, add, closeSheet, goTo, openApp, OWN_BATCH, post, told, type User } from "@/screen-test/upload-app";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";

// What a member is told once the sheet is closed, and before anything is sent.

describe("the message at the end, with the sheet closed", () => {
  /** What is in it, drawn as the toast would draw it. */
  const message = () => {
    const [words, { description }] = told.success.mock.calls.at(-1)! as [string, { description: ReactNode }];
    return { words, ...within(render(<div>{description}</div>).container) };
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
    expect(done.words).toBe(copy.upload.addedArchive);
    // The new photograph is at the top of the Feed, and the message would lie over it there.
    expect(told.success.mock.calls[0]![1]).toMatchObject({ position: "bottom-center" });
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
    expect(done.words).toBe(copy.upload.addedHeld);
    expect(done.getByRole("button", { name: copy.upload.view })).toBeInTheDocument();
    expect(done.queryByRole("button", { name: copy.share.button })).not.toBeInTheDocument();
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
