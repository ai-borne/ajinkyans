import { beforeEach, describe, expect, it, vi } from "vitest";
import UploadPage from "./page";

// The old upload address now only forwards to Me's upload sheet. A redirect is shown by the page throwing, as the real one does.
const redirects: string[] = [];

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    redirects.push(path);
    throw new Error(`redirect:${path}`);
  },
}));

beforeEach(() => {
  redirects.length = 0;
});

async function visit(query: Record<string, string | string[] | undefined>) {
  await expect(UploadPage({ searchParams: Promise.resolve(query) })).rejects.toThrow(/^redirect:/);
  return redirects.at(-1);
}

describe("the old upload address", () => {
  it("forwards to the upload sheet in Me, keeping a valid batch", async () => {
    expect(await visit({ batch: "1998" })).toBe("/me?add=1&batch=1998");
    expect(await visit({})).toBe("/me?add=1");
  });

  it("drops a bad batch and everything else in the query, so it can never send anyone elsewhere", async () => {
    expect(await visit({ batch: "//evil.example", next: "https://evil.example" })).toBe("/me?add=1");
    for (const target of redirects) expect(target.startsWith("/me?")).toBe(true);
  });
});
