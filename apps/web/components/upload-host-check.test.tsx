import { add, band, closeSheet, dialog, goTo, openApp, post, reopenApp, theSheet, TICK, told, widgets, world } from "@/screen-test/upload-app";
import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { told as diagnostics } from "@/screen-test/fake-diagnostics";

// The rare check for a member who has added a great many photographs, as they meet it.
const checks = () => document.querySelectorAll("[data-check]");
const tick = () => within(dialog()).getByRole("button", { name: TICK });
/** Posts three photographs, of which the server saves so many before it asks. */
async function postThree(count: number, answers?: (number | "dropped")[]) {
  diagnostics.forget();
  world.env.limit(count, answers);
  const app = openApp();
  await add(app.user, ["a.jpg", "b.jpg", "c.jpg"]);
  await post(app.user, 3);
  return app;
}
const needed = () => waitFor(() => expect(band()).toHaveTextContent(copy.status.check));
const show = (user: Awaited<ReturnType<typeof postThree>>["user"]) => user.click(within(band()).getByRole("button", { name: copy.status.show }));

describe("a member who adds photographs as people do", () => {
  it("never meets a check: none is drawn, loaded or sent", async () => {
    const { user } = openApp();
    await add(user, ["a.jpg", "b.jpg", "c.jpg"]);
    expect(checks()).toHaveLength(0);
    await post(user, 3);
    await waitFor(() => expect(world.env.saved()).toHaveLength(3));
    expect([widgets.length, world.env.checks.length]).toEqual([0, 0]);
  });
});

describe("a member who has added a great many", () => {
  it("is told in the band on whatever page they are, where nothing is drawn over it, and led to the check in the sheet", async () => {
    const { user } = await postThree(1);
    await needed();
    for (const path of ["/archive", "/settings", "/me"]) {
      act(() => goTo(path));
      expect([checks().length, theSheet()]).toEqual([0, null]);
    }
    await show(user);
    expect(dialog()).toContainElement(tick());
    expect(checks()).toHaveLength(1);
    expect(within(dialog()).getByText(copy.upload.check)).toBeInTheDocument();
    expect(within(dialog()).getByRole("button", { name: copy.upload.waitingForCheck })).toBeDisabled();
    // Said once, at the top. With large letters every further line would take the room the check needs.
    for (const words of [copy.status.check, copy.upload.mayLeave, copy.upload.stayOpen]) expect(within(dialog()).queryByText(words)).toBeNull();
    // Nothing is on its way, so nothing turns.
    expect(dialog().querySelector(".motion-safe\\:animate-spin")).toBeNull();
    await closeSheet(user);
    expect(checks()).toHaveLength(0);
    expect(band()).toHaveTextContent(copy.status.check);
  });

  it("passes it once, and the rest go on by themselves, each photograph saved once", async () => {
    const { user } = await postThree(1);
    await needed();
    await show(user);
    await user.click(tick());
    await waitFor(() => expect(world.env.saved().sort()).toEqual(["a.jpg", "b.jpg", "c.jpg"]));
    expect(world.env.checks).toEqual([`/api/v1/uploads/check ${JSON.stringify({ token: "token" })}`]);
    expect(checks()).toHaveLength(0);
    expect(await within(dialog()).findByText(copy.upload.addedManyArchive(3))).toBeInTheDocument();
    expect([told.error.mock.calls, diagnostics.reports]).toEqual([[], []]);
  });

  it("can try again when it did not go through, as often as it takes, and loses nothing", async () => {
    const { user } = await postThree(0, [403, "dropped", 200]);
    await needed();
    await show(user);
    for (let failed = 0; failed < 2; failed += 1) {
      await user.click(tick());
      expect(await within(dialog()).findByRole("alert")).toHaveTextContent(copy.upload.checkFailed);
      expect(world.env.saved()).toEqual([]);
      await user.click(within(dialog()).getByRole("button", { name: copy.upload.checkAgain }));
      expect(within(dialog()).queryByRole("alert")).not.toBeInTheDocument();
    }
    await user.click(tick());
    await waitFor(() => expect(world.env.saved()).toHaveLength(3));
    // The refusal is the server's to report. That no answer came is only known here.
    expect(diagnostics.reports).toEqual([{ area: "upload", step: "botCheck", error: expect.any(TypeError) }]);
  });

  it("has a check that Cloudflare could not give reported once, however often it says so, and is told", async () => {
    const { user } = await postThree(0);
    await needed();
    await show(user);
    const { onToken } = widgets.at(-1) as { onToken: (token: string) => void };
    for (let times = 0; times < 3; times += 1) await act(async () => onToken(""));
    expect(within(dialog()).getByRole("alert")).toHaveTextContent(copy.upload.checkFailed);
    expect(diagnostics.reports).toEqual([{ area: "upload", step: "botCheck" }]);
    expect(world.env.checks).toEqual([]);
  });

  it("goes on to hear that they are signed out, when it is the session that has ended", async () => {
    const { user } = await postThree(0, [401]);
    await needed();
    world.failNames = ["a.jpg", "b.jpg", "c.jpg"];
    await show(user);
    await user.click(tick());
    await waitFor(() => expect(checks()).toHaveLength(0));
    expect(within(dialog()).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("may close the app instead: the photographs are kept, and wait for the check at the next opening too", async () => {
    const app = await postThree(1);
    await needed();
    const again = reopenApp(app);
    await needed();
    await show(again.user);
    await again.user.click(tick());
    await waitFor(() => expect(world.env.saved().sort()).toEqual(["a.jpg", "b.jpg", "c.jpg"]));
  });

  it("meets it in a sheet that passes the accessibility check, before the controls that are switched off", async () => {
    const { user, container } = await postThree(0, [403]);
    await needed();
    await show(user);
    await user.click(tick());
    await within(dialog()).findByRole("alert");
    expect(await axe(container)).toHaveNoViolations();
    const controls = [...dialog().querySelectorAll("form button:not([disabled]), form a[href], form input:not([disabled])")];
    expect(controls[0]).toBe(tick());
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  });
});
