import { add, dialog, openApp, post, pressAdd, reopenApp, told, world } from "@/screen-test/upload-app";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";

// A photograph can be saved while its school numbers are not. The sheet is closed by then, so the member is told outside it, once for
// each post: the numbers were typed once for the whole post.
const timesTold = () => told.error.mock.calls.filter(([words]) => words === copy.upload.tagsNotSaved).length;
const added = (count: number) => waitFor(() => expect(told.success).toHaveBeenCalledTimes(count));

describe("school numbers that were not saved with an upload", () => {
  it("are told to the member in the approved words, with the sheet closed", async () => {
    const { user } = openApp();
    await add(user, ["untagged-a.jpg"]);
    await post(user, 1);
    await added(1);
    expect(copy.upload.tagsNotSaved).toBe("Added, but the school numbers were not saved. Open the photograph to add them again.");
    expect(timesTold()).toBe(1);
    expect(told.error.mock.calls[0]![1]).toMatchObject({ position: "bottom-center" });
  });

  it("are told at the top while the sheet is open again, clear of its button", async () => {
    world.env.hold();
    const { user } = openApp();
    await add(user, ["untagged-a.jpg"]);
    await post(user, 1);
    await pressAdd(user);
    expect(dialog()).toBeInTheDocument();
    world.env.release();
    await waitFor(() => expect(timesTold()).toBe(1));
    expect(told.error.mock.calls[0]![1]).not.toHaveProperty("position");
  });

  it("are not spoken of when every one was saved", async () => {
    const { user } = openApp();
    await add(user, ["a.jpg", "b.jpg"]);
    await post(user, 2);
    await added(1);
    expect(timesTold()).toBe(0);
  });

  it("are told once however many photographs of the post are affected, and again for the next post", async () => {
    const { user } = openApp();
    await add(user, ["untagged-a.jpg", "untagged-b.jpg", "c.jpg"]);
    await post(user, 3);
    await added(1);
    expect(timesTold()).toBe(1);
    await add(user, ["untagged-d.jpg"]);
    await post(user, 1);
    await added(2);
    expect(timesTold()).toBe(2);
  });

  it("are told at once though the rest of the post did not go, and not again when a retry sends the rest", async () => {
    world.failNames = ["untagged-b.jpg"];
    const { user } = openApp();
    await add(user, ["untagged-a.jpg", "untagged-b.jpg"]);
    await post(user, 2);
    await waitFor(() => expect(timesTold()).toBe(1));
    expect(told.success).not.toHaveBeenCalled();
    world.failNames = [];
    await user.click(screen.getByRole("link", { name: copy.profile.addPhotograph }));
    await user.click(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!);
    await added(1);
    expect(timesTold()).toBe(1);
  });

  it("are told for a photograph that goes on at the next opening", async () => {
    world.failNames = ["untagged-a.jpg"];
    const first = openApp();
    await add(first.user, ["untagged-a.jpg"]);
    await post(first.user, 1);
    await waitFor(() => expect(told.error).toHaveBeenCalled());
    expect(timesTold()).toBe(0);
    world.failNames = [];
    reopenApp(first);
    await waitFor(() => expect(timesTold()).toBe(1));
  });
});
