import { copy } from "../content/copy/index.ts";
import { RETIRED_LINK_PAGE } from "../lib/retired-links.ts";
import { expect, test } from "./policy-reports.ts";

// The retired links in the real build: middleware turns them away, so this holds what a unit test cannot.
const token = "a".repeat(43);

for (const path of [`/g/${token}`, "/glance"]) {
  test(`${path.split("/")[1]}: an old link lands on a clear page, with the token gone from the address`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL((url) => url.pathname === RETIRED_LINK_PAGE && url.search === "");
    await expect(page.getByRole("heading", { level: 1, name: copy.retired.title })).toBeVisible();
  });
}

test("the old link's photograph addresses no longer exist", async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000001";
  for (const path of ["/api/v1/glance/photos", `/api/v1/glance/photos/${id}/image/thumb`]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});
