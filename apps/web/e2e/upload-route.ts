import type { BrowserContext, Page } from "@playwright/test";

// Stands in for the upload route, which asks Cloudflare and has each picture looked at before it answers: neither can be had here. It
// keeps the one rule these tests are about, that a photograph is saved once for each upload key. The rest of the route has its own
// tests (lib/upload-photo.test.ts). The pictures themselves are not looked at: WebKit does not show them to a test.

/** One photograph as it was received. */
export type Received = { name: string; key: string; post: string; position: string; token: string; caption: string };
/** What becomes of a photograph the first time it is sent. Unless said, it is saved and answered. */
type First = "savedUnanswered" | "lost";

/** For one page, or for every page of a browser, for a test that closes one and opens another. */
export async function standInForUploads(page: Page | BrowserContext, firstTime: Record<string, First> = {}) {
  const received: Received[] = [];
  const saved = new Map<string, string>();
  await page.route("**/api/v1/uploads", async (route) => {
    const request = route.request();
    const form = await new Response(new Uint8Array(request.postDataBuffer()!), { headers: { "content-type": (await request.headerValue("content-type"))! } }).formData();
    const text = (field: string) => String(form.get(field));
    const { name } = form.get("master") as File;
    const fate = received.some((photo) => photo.name === name) ? undefined : firstTime[name];
    received.push({ name, key: text("uploadKey"), post: text("postKey"), position: text("position"), token: text("turnstileToken"), caption: text("occasionNote") });
    if (fate !== "lost" && !saved.has(text("uploadKey"))) saved.set(text("uploadKey"), name);
    // With no answer, only the phone's side can end it.
    if (!fate) await route.fulfill({ json: { id: crypto.randomUUID(), moderation: "clear" } });
  });
  return {
    received,
    /** The names of the photographs it holds, one for each it saved. */
    saved: () => [...saved.values()].sort(),
  };
}
