import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { expect, live } from "./member.ts";

// The open photo viewer, for the tests of it: where its photograph is, and hands on it.

export const viewerOf = (page: Page) => page.locator("[role=dialog][data-controls]");
export const openPhoto = (page: Page) => viewerOf(page).locator("[data-viewer-photo]:not([aria-hidden])");

/**
 * A photograph is ready on each side of the open one. A list brings only a post's first photographs, and the viewer stays where it is
 * until the rest have come, so nobody goes on before this.
 */
export const besideReady = (page: Page) => expect(viewerOf(page).locator("[data-viewer-photo]")).toHaveCount(3);

/** Opens a photograph from its square, and waits until it is sharp and its neighbours are ready. */
export async function openInViewer(page: Page, path: string, id: string): Promise<Locator> {
  await page.goto(path);
  await live(page);
  await page.locator(`button[data-photo-id="${id}"]`).click();
  await onPhoto(page, id);
  await besideReady(page);
  return viewerOf(page);
}

export async function onPhoto(page: Page, id: string): Promise<void> {
  const picture = viewerOf(page).getByRole("img");
  await expect(picture).toHaveAttribute("src", new RegExp(`/photos/${id}/image/display`));
  await expect(picture).toHaveCSS("opacity", "1");
}

/** Opens the open photograph's details from the viewer's menu, and gives their sheet. */
export async function openDetails(page: Page): Promise<Locator> {
  await viewerOf(page).getByRole("button", { name: copy.photo.more }).click();
  await viewerOf(page).getByRole("menuitem", { name: copy.photo.details }).click();
  const details = page.getByRole("dialog", { name: copy.photo.details });
  await expect(details).toBeVisible();
  return details;
}

export type Spot = { x: number; y: number };
export type Room = Spot & { width: number; height: number };

/** Where the open photograph's space is on the screen, zoom and all. */
export const photoRoom = async (page: Page): Promise<Room> => (await openPhoto(page).locator("> div").boundingBox())!;

/** Fingers on the photograph, as a phone reports them: `path` is where each finger is, step after step. */
export const touch = (page: Page, path: readonly (readonly Spot[])[]) =>
  page.evaluate(async (path) => {
    const stage = document.querySelector("[data-viewer-stage]")!;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const say = (type: string, at: { x: number; y: number }, id: number) =>
      stage.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id + 10, pointerType: "touch", isPrimary: id === 0, clientX: at.x, clientY: at.y }));
    path[0]!.forEach((at, id) => say("pointerdown", at, id));
    for (const step of path.slice(1)) {
      step.forEach((at, id) => say("pointermove", at, id));
      await frame();
    }
    path.at(-1)!.forEach((at, id) => say("pointerup", at, id));
  }, path);
