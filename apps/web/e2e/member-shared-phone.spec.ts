import { createServerClient } from "@supabase/ssr";
import type { BrowserContext, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { E2E_ADDRESSES, FAKE_KEYS } from "../lib/e2e-env.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { openAndAdd, post, uploadSheet } from "./adding.ts";
import { emptyStorage, fillStorage, photosKept, seeAll } from "./device-photos.ts";
import { ACCOUNTS, ADMIN_EMAIL, UNANSWERED_EMAIL } from "./fake-accounts.ts";
import { MEMBER } from "./fake-data.ts";
import { expect, live, signIn, tab, test } from "./member.ts";
import { changeCity, openAccount, openProfile, settingsAddress } from "./settings.ts";
import { heading } from "./taps.ts";
import { standInForUploads } from "./upload-route.ts";

// One phone, two members, one after the other. However the first one's visit ends, the next person finds nothing of it: no photograph,
// no unsent upload, no half-made post, no caption, no notice and no name. The real build with its real storage. The photographs have tests
// of their own, below: they need the real service worker, and Safari's engine then sends past the stand-in for uploads.

const NEXT = ACCOUNTS.find(({ email }) => email === ADMIN_EMAIL)!;
const UNSENT = { file: "made-up-unsent.jpg", caption: "Made up, by the well" };
const HALF_MADE = { file: "made-up-half.jpg", caption: "Made up, half written" };
const TRACES = [MEMBER.id, MEMBER.username, UNSENT.file, UNSENT.caption, HALF_MADE.file, HALF_MADE.caption];
/** Long enough for an upload that should not happen to have begun. */
const aWhile = (page: Page) => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1500)));

/** Every word this browser keeps for the site: its storage, its databases, and the names in its caches. */
const everyWordKept = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const settled = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => Object.assign(request, { onsuccess: () => resolve(request.result), onerror: () => reject(request.error) }));
    const words: unknown[] = [{ ...localStorage }, { ...sessionStorage }];
    for (const { name } of await indexedDB.databases()) {
      const database = await settled(indexedDB.open(name!));
      for (const store of database.objectStoreNames) words.push(name, store, await settled(database.transaction(store).objectStore(store).getAll()));
      database.close();
    }
    for (const name of await caches.keys()) words.push(name, (await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname));
    // A file is written by its name, which JSON alone would leave out.
    return JSON.stringify(words, (_, value: unknown) => (value instanceof File ? value.name : value));
  });
const tracesKept = async (page: Page) => {
  const words = await everyWordKept(page);
  return TRACES.filter((trace) => words.includes(trace));
};

/** The member posts a photograph that never arrives. */
async function visit(page: Page, context: BrowserContext, picture: Buffer) {
  const server = await standInForUploads(context, { [UNSENT.file]: "lost" });
  const sheet = await openAndAdd(page, [UNSENT.file], picture);
  await expect(sheet.locator(":focus")).toHaveCount(1);
  await sheet.getByRole("textbox", { name: copy.upload.note }).fill(UNSENT.caption);
  await post(sheet, 1);
  await expect.poll(() => server.received.length).toBe(1);
  // What is looked for afterwards is really there now, so finding nothing then means something.
  expect(await tracesKept(page)).toEqual([MEMBER.id, UNSENT.file, UNSENT.caption]);
  return server;
}

async function halfMadePost(page: Page, picture: Buffer): Promise<void> {
  const sheet = await openAndAdd(page, [HALF_MADE.file], picture);
  await expect(sheet.locator(":focus")).toHaveCount(1);
  await sheet.getByRole("textbox", { name: copy.upload.note }).fill(HALF_MADE.caption);
}

/** The session ends on the server: signed out on another device, or run out. This browser is told nothing and keeps its cookies. */
async function endSessionElsewhere(context: BrowserContext): Promise<void> {
  const cookies = await context.cookies(E2E_ADDRESSES.member);
  const client = createServerClient(E2E_ADDRESSES.backend, FAKE_KEYS.anon, { cookies: { getAll: () => cookies, setAll: () => undefined } });
  const { error } = await client.auth.signOut({ scope: "global" });
  if (error) throw error;
}

async function nobodyIsHere(page: Page): Promise<void> {
  await expect(page.locator("[data-home]")).toBeVisible();
  await expect.poll(() => tracesKept(page)).toEqual([]);
}

/** The next member signs in and goes round. */
async function nextMemberFindsNothing(page: Page, context: BrowserContext, server: Awaited<ReturnType<typeof visit>>): Promise<void> {
  const sent = server.received.length;
  await signIn(context, NEXT.email);
  await page.goto(MEMBER_PATHS.notifications);
  await live(page);
  await expect(page.getByText(copy.notices.empty)).toBeVisible();
  await page.goto(settingsAddress("profile"));
  await expect(page.getByLabel(copy.profile.username)).toHaveValue(NEXT.profile!.username);
  for (const words of [MEMBER.username, MEMBER.school_number]) expect(await page.content()).not.toContain(words);
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await aWhile(page);
  await expect(uploadSheet(page)).toHaveCount(0);
  for (const { caption } of [UNSENT, HALF_MADE]) await expect(page.getByText(caption)).toHaveCount(0);
  expect(server.received, "nothing of the first member's is sent for the second").toHaveLength(sent);
  await expect.poll(() => tracesKept(page)).toEqual([]);
}

test("after a sign-out: with a half-made post open in a second tab, with Back, and for the next member", async ({ memberPage: page, context, picture }) => {
  const server = await visit(page, context, picture);
  const second = await context.newPage();
  await halfMadePost(second, picture);

  await openAccount(page);
  await page.getByRole("button", { name: copy.signOut, exact: true }).click();
  await page.getByRole("dialog", { name: copy.leaving.title }).getByRole("button", { name: copy.leaving.remove }).click();
  await nobodyIsHere(page);
  await nobodyIsHere(second);
  await expect(second.getByText(HALF_MADE.caption)).toHaveCount(0);

  await page.goBack();
  await expect(heading(page, copy.login.title)).toBeVisible();
  await expect.poll(() => tracesKept(page)).toEqual([]);
  await nextMemberFindsNothing(page, context, server);
});

test("after a session that ends by itself: the next tap leaves the page, and Back shows the sign-in", async ({ memberPage: page, context, picture }) => {
  const server = await visit(page, context, picture);
  await endSessionElsewhere(context);
  await tab(page, copy.nav.me).click();
  await nobodyIsHere(page);
  await page.goBack();
  await expect(heading(page, copy.login.title)).toBeVisible();
  await expect.poll(() => tracesKept(page)).toEqual([]);
  await nextMemberFindsNothing(page, context, server);
});

test("after a session that ends by itself: a form with something typed in it does not hold its page", async ({ memberPage: page, context }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  await openProfile(page);
  const typed = await changeCity(page);
  // Unheard, the browser's own question about leaving would be answered by Playwright itself.
  const questions: string[] = [];
  page.on("dialog", (dialog) => (questions.push(dialog.type()), void dialog.accept()));
  await endSessionElsewhere(context);
  const second = await context.newPage();
  await second.goto("/");
  await nobodyIsHere(second);
  await nobodyIsHere(page);
  await expect(page.getByText(typed)).toHaveCount(0);
  expect(questions, "nobody is asked whether to stay").toEqual([]);
});

test("after a session that ends while the browser is closed: the next member opens it and finds nothing", async ({ memberPage: page, context, picture }) => {
  const server = await visit(page, context, picture);
  await endSessionElsewhere(context);
  const reopened = await context.newPage();
  await page.close();
  await nextMemberFindsNothing(reopened, context, server);
});

test.describe("the photographs a member has looked at", () => {
  test.use({ serviceWorkers: "allow", pictures: "real" });
  test.beforeAll(({ picture }) => fillStorage(picture));
  test.afterAll(() => emptyStorage());

  const membersKept = async (page: Page) => Object.keys(await photosKept(page));
  async function lookAtAll(page: Page, context: BrowserContext): Promise<void> {
    await seeAll(page, MEMBER_PATHS.feed);
    await expect.poll(() => membersKept(page)).toEqual([MEMBER.id]);
    await endSessionElsewhere(context);
  }

  test("are gone from the screen and the device at the next tap once the session has ended, with Back too", async ({ memberPage: page, context }) => {
    await lookAtAll(page, context);
    await tab(page, copy.nav.me).click();
    await nobodyIsHere(page);
    expect(await membersKept(page)).toEqual([]);
    await page.goBack();
    await expect(heading(page, copy.login.title)).toBeVisible();
    await expect(page.locator("button[data-photo-id]")).toHaveCount(0);
  });

  test("are gone when the next member is the first to open the browser after the session has ended", async ({ memberPage: page, context }) => {
    await lookAtAll(page, context);
    const reopened = await context.newPage();
    await page.close();
    await signIn(context, NEXT.email);
    await reopened.goto(MEMBER_PATHS.settings);
    await expect.poll(() => membersKept(reopened)).toEqual([NEXT.id]);
  });
});

test("after a sign-out that the sign-in service did not answer: nothing is left, the member is told, and it is finished", async ({ page, context }) => {
  await signIn(context, UNANSWERED_EMAIL);
  const before = await context.cookies(E2E_ADDRESSES.member);
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  // The first try from the home page finds no line, as it would while the service is still away.
  await page.route("**/api/v1/auth/sign-out", (route) => route.abort(), { times: 1 });
  const firstTry = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/v1/auth/sign-out"));
  await openAccount(page);
  await page.getByRole("button", { name: copy.signOut, exact: true }).click();
  await firstTry;
  await expect(page.locator("[data-home]")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(copy.unfinishedSignOut.waiting);
  const kept = await context.cookies(E2E_ADDRESSES.member);
  expect(kept.filter(({ name }) => name.startsWith("sb-"))).toEqual([]);
  expect(kept.filter(({ httpOnly }) => httpOnly)).toHaveLength(1);

  await page.reload();
  await expect(page.getByRole("status")).toHaveText(copy.unfinishedSignOut.done);
  expect((await context.cookies(E2E_ADDRESSES.member)).filter(({ httpOnly }) => httpOnly)).toEqual([]);
  // The session as another device would still hold it.
  await context.addCookies(before);
  await page.goto(MEMBER_PATHS.me);
  await expect(heading(page, copy.login.title)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("status")).toHaveCount(0);
});
