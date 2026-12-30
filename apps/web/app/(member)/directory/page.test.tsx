import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import DirectoryPage from "./page";

// The real page, with the signed-in viewer made up and the list (tested on its own) stood in for.
const { getViewer, requireVouched } = vi.hoisted(() => ({ getViewer: vi.fn(), requireVouched: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
vi.mock("@/lib/env", () => ({ workerEnv: () => ({ TURNSTILE_SITE_KEY: "site-key" }) }));
vi.mock("@/lib/viewer", () => ({ getViewer, requireVouched }));
vi.mock("@/components/directory-list", () => ({ DirectoryList: ({ siteKey }: { siteKey: string }) => <p>{`list ${siteKey}`}</p> }));

beforeEach(() => {
  getViewer.mockResolvedValue({ vouchingEnabled: true });
  requireVouched.mockResolvedValue({});
});

describe("the page to vouch for others", () => {
  it("says how many a member can vouch for, and from when, before they meet the limit", async () => {
    render(await DirectoryPage());
    expect(screen.getByText(copy.directory.limits)).toBeVisible();
    expect(screen.getByText("list site-key")).toBeVisible();
  });

  it("is not there while vouching is off, and not for a member who still waits", async () => {
    getViewer.mockResolvedValue({ vouchingEnabled: false });
    await expect(DirectoryPage()).rejects.toThrow("to /archive");
    getViewer.mockResolvedValue({ vouchingEnabled: true });
    requireVouched.mockRejectedValue(new Error("to /enter"));
    await expect(DirectoryPage()).rejects.toThrow("to /enter");
  });
});
