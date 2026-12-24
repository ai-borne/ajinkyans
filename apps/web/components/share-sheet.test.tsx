import { render, screen, waitFor, within } from "@testing-library/react";
import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { memberImages } from "@/view-models/photo-images";
import { ShareButton } from "./share-button";

// The Share button and its sheet as a member uses them: the real view-model and the browser's own clipboard. Only the
// server's answer and the new window are stood in for. jsdom has no system share sheet, so it copies, like a desktop.
const origin = window.location.origin;
const family = `${origin}/s/token-made-by-the-server`;
const photoId = "7f9c2a52-1d6e-4c1b-9a51-2f3b8c0d4e11";
const updatedAt = "2026-12-01T00:00:00Z";
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.history.replaceState(null, "");
  fetchMock = vi.fn(async (path: string) =>
    path.includes("/image/")
      ? new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/webp" } })
      : new Response(JSON.stringify({ url: family, expiresAt: "2026-12-23T10:00:00Z" }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

async function openSheet(element = <ShareButton context={{ kind: "batch", year: 1978 }} role="alumnus" />) {
  const user = userEvent.setup();
  const view = render(element);
  await user.click(screen.getByRole("button", { name: copy.share.open }));
  return { user, sheet: screen.getByRole("dialog", { name: copy.share.title }), ...view };
}

describe("Share sheet", () => {
  it("opens one sheet, titled from the content file, from a Share button named from it", async () => {
    const { sheet } = await openSheet();
    expect(sheet).toHaveAttribute("aria-modal", "true");
  });

  it("names every option from the content file, explains who can open it, and gives it room for a finger", async () => {
    const { sheet } = await openSheet();
    const notes = [copy.share.membersNote, copy.share.familyNote(SHARE_LINK_HOURS), copy.share.whatsappNote];
    [copy.share.membersLink, copy.share.familyLink, copy.share.whatsappBatch].forEach((label, index) => {
      const option = within(sheet).getByRole("button", { name: label });
      expect(option).toHaveClass("touch-target");
      expect(option).toHaveAccessibleDescription(notes[index]);
    });
  });

  it("copies the batch's members page and says so", async () => {
    const { user, sheet } = await openSheet();
    await user.click(within(sheet).getByRole("button", { name: copy.share.membersLink }));
    expect(await navigator.clipboard.readText()).toBe(`${origin}/batch/1978`);
    expect(within(sheet).getByRole("status")).toHaveTextContent(copy.share.copied);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks the server for the batch's family link once, copies it and says so with the family link's words", async () => {
    const { user, sheet } = await openSheet();
    await user.click(within(sheet).getByRole("button", { name: copy.share.familyLink }));
    await waitFor(() => expect(within(sheet).getByRole("status")).toHaveTextContent(copy.share.familyCopied(SHARE_LINK_HOURS)));
    await user.click(within(sheet).getByRole("button", { name: copy.share.familyLink }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/shares",
      expect.objectContaining({ method: "POST", credentials: "include", body: JSON.stringify({ kind: "batch", batchYear: 1978 }) }),
    );
    expect(await navigator.clipboard.readText()).toBe(family);
  });

  it("sends a photograph itself, and saves it on a browser that cannot share files", async () => {
    const created = vi.fn(() => "blob:picture");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const { user, sheet } = await openSheet(<ShareButton context={{ kind: "photo", photoId, updatedAt }} role="alumnus" />);
    const send = within(sheet).getByRole("button", { name: copy.share.sendPhoto });
    expect(send).toHaveAccessibleDescription(copy.share.sendPhotoNote);
    expect(within(sheet).queryByRole("button", { name: copy.share.familyLink })).not.toBeInTheDocument();
    await user.click(send);
    await waitFor(() => expect(within(sheet).getByRole("status")).toHaveTextContent(copy.share.photoSaved));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(memberImages({ id: photoId, updated_at: updatedAt }).display);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("shows the link to copy by hand when the browser blocks copying", async () => {
    const { user, sheet } = await openSheet();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new DOMException("no", "NotAllowedError"));
    await user.click(within(sheet).getByRole("button", { name: copy.share.membersLink }));
    expect(within(sheet).getByRole("status")).toHaveTextContent(copy.share.blocked);
    expect(within(sheet).getByRole("textbox", { name: copy.share.linkLabel })).toHaveValue(`${origin}/batch/1978`);
    expect(within(sheet).getByRole("textbox", { name: copy.share.linkLabel })).toHaveAttribute("readonly");
  });

  it("opens WhatsApp in a new window that cannot reach back to this page", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { user, sheet } = await openSheet();
    await user.click(within(sheet).getByRole("button", { name: copy.share.whatsappBatch }));
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/\?text=/), "_blank", "noopener,noreferrer");
  });

  it("offers no family link for the whole archive, to anyone, an admin included", async () => {
    await openSheet(<ShareButton context={{ kind: "archive" }} role="admin" />);
    expect(screen.queryByRole("button", { name: copy.share.familyLink })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.share.whatsappBatch })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.share.membersLink })).toBeInTheDocument();
  });

  it("closes with Escape and gives the focus back to the Share button", async () => {
    const { user } = await openSheet();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: copy.share.open })).toHaveFocus();
  });

  it("passes the accessibility check while open, with a message and a link to copy showing", async () => {
    const { user, sheet, container } = await openSheet();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new DOMException("no", "NotAllowedError"));
    await user.click(within(sheet).getByRole("button", { name: copy.share.membersLink }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
