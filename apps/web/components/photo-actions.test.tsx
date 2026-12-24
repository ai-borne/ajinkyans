import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REPORT_REASONS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeSupabase, withProviders } from "@/screen-test/fake-supabase";
import type { LikeView } from "@/view-models/use-likes";
import { PhotoActions } from "./photo-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const photoId = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const member = "11111111-1111-4111-8111-111111111111";
const uploader = { id: "22222222-2222-4222-8222-222222222222", name: "Meera" };
let view: LikeView;
const likes = { viewOf: vi.fn(() => view), toggle: vi.fn() };
let database: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  view = { liked: false, count: 12 };
  likes.viewOf.mockClear();
  likes.toggle.mockClear();
  database = fakeSupabase({ photo_reports: {}, member_blocks: {} });
  window.history.replaceState(null, "");
});

function row({ held = false, tone = "page", own = false }: { held?: boolean; tone?: "page" | "viewer" | "card"; own?: boolean } = {}) {
  const { Providers } = withProviders(database.client);
  return render(
    <Providers>
      <PhotoActions photoId={photoId} updatedAt={null} role="alumnus" held={held} likes={likes} tone={tone} memberId={member} uploader={own ? { ...uploader, id: member } : uploader} />
    </Providers>,
  );
}

const buttonsIn = (group: HTMLElement) => within(group).getAllByRole("button").map((button) => button.textContent);

describe("PhotoActions screen", () => {
  it("is one group, named from the content file, holding exactly Like, Share and Report in that order, each with room for a finger", () => {
    row();
    const group = screen.getByRole("group", { name: copy.likes.actions });
    expect(buttonsIn(group)).toEqual([copy.likes.like, copy.share.open, copy.report.open]);
    for (const button of within(group).getAllByRole("button")) expect(button).toHaveClass("touch-target");
  });

  it("has no Report on the member's own photograph", () => {
    row({ own: true });
    expect(buttonsIn(screen.getByRole("group", { name: copy.likes.actions }))).toEqual([copy.likes.like, copy.share.open]);
  });

  it.each(["card", "viewer"] as const)("is Like with its count and Share, neither in a box, each with room for a finger (%s)", async (tone) => {
    const { container } = row({ tone });
    const buttons = within(screen.getByRole("group", { name: copy.likes.actions })).getAllByRole("button");
    expect(buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([copy.likes.likeWithCount(12), copy.share.open]);
    for (const button of buttons) {
      expect(button).toHaveClass("touch-target");
      expect(button.className.split(" ")).not.toContain("border");
    }
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows this photograph's count and pressed state, and hands a tap on Like over with its id only", async () => {
    view = { liked: true, count: 1 };
    row();
    expect(likes.viewOf).toHaveBeenCalledWith(photoId);
    expect(screen.getByText(copy.likes.count(1))).toBeInTheDocument();
    const like = screen.getByRole("button", { name: copy.likes.like });
    expect(like).toHaveAttribute("aria-pressed", "true");
    await userEvent.setup().click(like);
    expect(likes.toggle).toHaveBeenCalledWith(photoId);
  });

  it("opens the one Share sheet for this photograph", async () => {
    row({ tone: "viewer" });
    await userEvent.setup().click(screen.getByRole("button", { name: copy.share.open }));
    expect(screen.getByRole("dialog", { name: copy.share.title })).toBeInTheDocument();
  });

  it("reports with a reason, thanks the member, then offers to block the uploader, who is blocked once confirmed", async () => {
    const user = userEvent.setup();
    row();
    await user.click(screen.getByRole("button", { name: copy.report.open }));
    const dialog = screen.getByRole("dialog", { name: copy.report.title });
    await user.click(within(dialog).getByRole("radio", { name: copy.report.reasons[REPORT_REASONS[0]] }));
    await user.click(within(dialog).getByRole("button", { name: copy.report.send }));
    expect(await within(dialog).findByText(copy.report.thanks)).toBeInTheDocument();
    expect(database.asked).toContainEqual(["photo_reports", "insert", { photo_id: photoId, reason: REPORT_REASONS[0], note: null }]);
    await user.click(within(dialog).getByRole("button", { name: copy.block.ask("Meera") }));
    await user.click(within(dialog).getByRole("button", { name: copy.block.confirm }));
    expect(await within(dialog).findByText(copy.block.blocked("Meera"))).toBeInTheDocument();
    expect(database.asked).toContainEqual([
      "member_blocks",
      "upsert",
      { blocked_id: uploader.id },
      { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true },
    ]);
    expect(JSON.stringify(database.asked)).not.toContain(member);
  });

  it("shows no row at all on a held photograph", () => {
    const { container } = row({ held: true });
    expect(container).toBeEmptyDOMElement();
    expect(likes.viewOf).not.toHaveBeenCalled();
  });

  it("has no accessibility violations on the page or in the viewer", async () => {
    const page = row();
    expect(await axe(page.container)).toHaveNoViolations();
    page.unmount();
    const viewer = row({ tone: "viewer" });
    expect(await axe(viewer.container)).toHaveNoViolations();
  });
});
