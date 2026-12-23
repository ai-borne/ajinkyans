import { beforeEach, describe, expect, it, vi } from "vitest";
import DirectoryLayout from "./directory/layout";
import PhotoLayout from "./photo/[id]/layout";
import ReviewLayout from "./review/layout";

// The checks that run before a screen's outline is sent. Whatever a page would refuse has to be refused here first, or the
// answer has already begun as a plain 200.
const { asked, loadPhoto, requireVouched } = vi.hoisted(() => ({ asked: { onlyForOutline: false }, loadPhoto: vi.fn(), requireVouched: vi.fn() }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not-found");
  },
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock("@/lib/placeholder-request-server", () => ({ isPlaceholderRequest: async () => asked.onlyForOutline }));
vi.mock("@/lib/viewer", () => ({ requireVouched }));
vi.mock("@/lib/photo-page", () => ({ loadPhoto }));

const viewer = (role: string, vouchingEnabled = true) => ({ profile: { id: "u9", role }, vouchingEnabled });
const photo = () => PhotoLayout({ children: "the page", params: Promise.resolve({ id: "p1" }) });

beforeEach(() => {
  asked.onlyForOutline = false;
  loadPhoto.mockReset().mockResolvedValue({ id: "p1" });
  requireVouched.mockReset().mockResolvedValue(viewer("alumnus"));
});

describe("the check before a photograph's outline", () => {
  it("lets a photograph this member may see through", async () => {
    expect(await photo()).toBe("the page");
    expect(loadPhoto).toHaveBeenCalledWith("p1");
  });

  it("answers not-found itself when there is no such photograph", async () => {
    loadPhoto.mockResolvedValue(null);
    await expect(photo()).rejects.toThrow("not-found");
  });

  it("turns away somebody who may not be here, without a word on whether the photograph exists", async () => {
    requireVouched.mockRejectedValue(new Error("redirect /waiting"));
    for (const found of [{ id: "p1" }, null]) {
      loadPhoto.mockResolvedValue(found);
      await expect(photo()).rejects.toThrow("redirect /waiting");
    }
  });

  it("looks the photograph up beside the member, and not after", async () => {
    requireVouched.mockReturnValue(new Promise(() => undefined));
    void photo();
    await vi.waitFor(() => expect(loadPhoto).toHaveBeenCalled());
  });

  it("reads nothing at all for an outline fetched ahead", async () => {
    asked.onlyForOutline = true;
    expect(await photo()).toBe("the page");
    expect(requireVouched).not.toHaveBeenCalled();
    expect(loadPhoto).not.toHaveBeenCalled();
  });
});

describe("the check before the other outlines", () => {
  it("sends everyone but an admin from Review to the Feed", async () => {
    await expect(ReviewLayout({ children: "the page" })).rejects.toThrow("redirect /archive");
    requireVouched.mockResolvedValue(viewer("admin"));
    expect(await ReviewLayout({ children: "the page" })).toBe("the page");
  });

  it("sends a member from Directory to the Feed while vouching is off", async () => {
    expect(await DirectoryLayout({ children: "the page" })).toBe("the page");
    requireVouched.mockResolvedValue(viewer("alumnus", false));
    await expect(DirectoryLayout({ children: "the page" })).rejects.toThrow("redirect /archive");
  });
});
