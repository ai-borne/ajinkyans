import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { taggedLine } from "../view-models/post-card.ts";
import { accessibilityProblems } from "./axe.ts";
import { FEED_PHOTOS, uuid } from "./fake-data.ts";
import { doubleTheLetters, lookAt, measure, settled } from "./look.ts";
import { expect, live, remember, test } from "./member.ts";
import { cross, mayRemove, readAgainAs } from "./tagging.ts";
import { onPhoto, openDetails } from "./viewer.ts";

// Taking a tag off in the real build, at every size: in a photograph's details over the Feed, and on its own page. Who may is the
// database's to say, and is tested there (packages/core/src/remove-tags.integration.test.ts).

// The member's own, with a batchmate tagged.
const PHOTO = FEED_PHOTOS[3]!;
const NAME = PHOTO.tagged_usernames[0]!;
const yes = { name: copy.review.removeYes };

test("a tag taken off in the viewer goes from the details, and from the Feed under them", async ({ memberPage: page, baseURL }) => {
  await remember(page.context(), baseURL!, "single");
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  const post = page.locator("li, article").filter({ has: page.locator(`button[data-photo-id="${PHOTO.id}"]`) }).last();
  await expect(post.getByText(taggedLine([NAME])!)).toBeVisible();
  await page.locator(`button[data-photo-id="${PHOTO.id}"]`).click();
  await onPhoto(page, PHOTO.id);
  const details = await openDetails(page);

  await expect(cross(details, NAME)).toBeVisible();
  // Measured where the sheet comes to rest, as every screen's controls are (look.ts).
  const button = (await measure(page)).controls.find(({ name }) => name.includes(copy.photo.removeTag(NAME)))!;
  expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(lookAt(page.viewportSize()!.width, "light").touch);
  expect(await accessibilityProblems(page)).toEqual([]);

  await cross(details, NAME).click();
  await expect(details.getByText(copy.photo.removeTagAsk(NAME))).toBeFocused();
  await settled(page);
  expect(await accessibilityProblems(page)).toEqual([]);

  await readAgainAs(page, PHOTO.id, []);
  await mayRemove(page, []);
  await details.getByRole("button", yes).click();
  await expect(page.getByText(copy.photo.tagRemoved)).toBeVisible();
  await expect(details.getByText(copy.photo.taggedNone)).toBeFocused();
  await page.goBack();
  await expect(details).toBeHidden();
  await expect((await openDetails(page)).getByText(copy.photo.taggedNone)).toBeVisible();
  await page.goBack();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(`button[data-photo-id="${PHOTO.id}"]`)).toBeVisible();
  await expect(post.getByText(taggedLine([NAME])!)).toHaveCount(0);
});

test("on the photograph's own page, from the keyboard, and a member is told what taking off their own tag means", async ({ memberPage: page }) => {
  await page.goto(`/photo/${PHOTO.id}`);
  await live(page);
  await expect(cross(page, NAME)).toBeVisible();
  expect((await measure(page)).clashes).toEqual([]);
  expect(await accessibilityProblems(page)).toEqual([]);
  await cross(page, NAME).press("Enter");
  await page.getByRole("button", { name: copy.review.cancel }).press("Enter");
  await expect(cross(page, NAME)).toBeFocused();
  await cross(page, NAME).press("Enter");
  await page.getByRole("button", yes).press("Enter");
  await expect(page.getByText(copy.photo.tagRemoved)).toBeVisible();
  await expect(cross(page, NAME)).toHaveCount(0);
  await expect(page.getByText(copy.photo.taggedNone)).toBeVisible();

  await mayRemove(page, [{ id: uuid(9, 1), name: NAME, own: true }]);
  await page.reload();
  await live(page);
  await cross(page, NAME).click();
  await expect(page.getByText(copy.photo.removeOwnTagAsk)).toBeFocused();
  // The server knows of no such tag, so it refuses. That is said, and the tag stays.
  await page.getByRole("button", yes).click();
  await expect(page.getByText(copy.photo.tagRemoveFailed)).toBeVisible();
  await expect(cross(page, NAME)).toBeFocused();
});

test("a photograph with every tag used, long names and large letters still has room for each button", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await page.locator(`button[data-photo-id="${PHOTO.id}"]`).click();
  await onPhoto(page, PHOTO.id);
  const names = Array.from({ length: 20 }, (_, n) => (n % 2 === 0 ? String(1200 + n) : `Made Up Alumnus With A Long Name ${"abcdefghijklmnopqrst"[n]}`));
  await readAgainAs(page, PHOTO.id, names);
  const details = await openDetails(page);
  await mayRemove(page, names.map((name, n) => ({ id: uuid(9, n + 1), name, own: false })));
  await cross(details, NAME).click();
  await details.getByRole("button", yes).click();
  await expect(cross(details, names[1]!)).toBeVisible();
  await expect(details.locator("form li")).toHaveCount(names.length);
  const fits = async () => {
    const { clashes, sideways } = await measure(page);
    expect({ clashes, sideways }).toEqual({ clashes: [], sideways: 0 });
  };
  await fits();
  await doubleTheLetters(page);
  await fits();
  await cross(details, names[1]!).click();
  await expect(details.getByText(copy.photo.removeTagAsk(names[1]!))).toBeFocused();
  await fits();
});
