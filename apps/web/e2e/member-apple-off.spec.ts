import { copy } from "../content/copy/index.ts";
import { APPLE_ORIGIN } from "../lib/apple-token.ts";
import { APPLE_EMAIL } from "./fake-accounts.ts";
import { expect, live, test } from "./member.ts";
import { settingsAddress } from "./settings.ts";
import { PROVIDER_WORDS } from "./stand-ins.ts";

// Switching Apple off before an account is deleted, in the real build. Apple's own pages are stood in for.

const ACCOUNT = settingsAddress("account");
const words = copy.settings;

test.describe("with Apple connected", () => {
  test.use({ signedInAs: APPLE_EMAIL });

  test("deleting the account goes to Apple first, and a member who stops there finds the sheet as it was", async ({ memberPage: page }) => {
    const { apple } = words.deleteAccount;
    let asked = new URL(APPLE_ORIGIN);
    await page.route(`${APPLE_ORIGIN}/**`, (route) => {
      asked = new URL(route.request().url());
      const back = `${asked.searchParams.get("redirect_uri")}?error=user_cancelled_authorize&state=${asked.searchParams.get("state")}`;
      return route.fulfill({ contentType: "text/html", body: `<a href="${back.replaceAll("&", "&amp;")}">${PROVIDER_WORDS.apple}</a>` });
    });
    await page.goto(ACCOUNT);
    await live(page);
    await page.getByRole("button", { name: words.deleteAccount.open }).click();
    await page.getByRole("button", { name: apple.confirm }).click();
    await page.getByRole("link", { name: PROVIDER_WORDS.apple }).click();
    await expect(page.getByRole("dialog").getByText(apple.back.appleStopped)).toBeVisible();
    await expect(page.getByRole("button", { name: words.deleteAccount.confirm })).toHaveCount(0);
    expect(asked.searchParams.get("nonce")).toBeTruthy();
  });
});
