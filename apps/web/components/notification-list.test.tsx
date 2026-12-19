import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "@/screen-test/axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTICE_KINDS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { NoticeLine } from "@/view-models/notice-lines";
import { useNotices } from "@/view-models/use-notices";
import { NotificationList } from "./notification-list";

vi.mock("@/view-models/use-notices", () => ({ useNotices: vi.fn() }));

const markRead = vi.fn(() => Promise.resolve());
const line = (over: Partial<NoticeLine>): NoticeLine => ({
  id: "n0",
  kind: NOTICE_KINDS.tag,
  actorName: null,
  schoolNumber: null,
  href: null,
  unread: false,
  ...over,
});
const unread = line({ id: "n1", schoolNumber: "1985-042", href: "/photo/p1", unread: true });
const read = line({ id: "n2", schoolNumber: "1990-007" });
const liked = line({ id: "n3", kind: NOTICE_KINDS.like, actorName: "Meera", href: "/photo/p2", unread: true });
const likedRemoved = line({ id: "n4", kind: NOTICE_KINDS.like, actorName: "Vikram" });
const likedUnnamed = line({ id: "n5", kind: NOTICE_KINDS.like });

function showing(rows: NoticeLine[], loading = false) {
  vi.mocked(useNotices).mockReturnValue({ loading, rows, markRead } as unknown as ReturnType<typeof useNotices>);
}

describe("NotificationList screen", () => {
  beforeEach(() => markRead.mockClear());

  it("says it is loading, using the content file", () => {
    showing([], true);
    render(<NotificationList userId="u1" />);
    expect(screen.getByText(copy.notices.loading)).toBeInTheDocument();
  });

  it("says there is nothing yet, using the content file", () => {
    showing([]);
    render(<NotificationList userId="u1" />);
    expect(screen.getByText(copy.notices.empty)).toBeInTheDocument();
  });

  it("writes every notice from the content file", () => {
    showing([unread, read]);
    render(<NotificationList userId="u1" />);
    expect(screen.getByText(copy.notices.tagged("1985-042"))).toBeInTheDocument();
    expect(screen.getByText(copy.notices.tagged("1990-007"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.notices.open })).toHaveAttribute("href", "/photo/p1");
    expect(screen.getAllByRole("button", { name: copy.notices.markRead })).toHaveLength(1);
  });

  it("words a like notice from the content file, naming the liker, and links to the photograph", () => {
    showing([liked]);
    render(<NotificationList userId="u1" />);
    expect(screen.getByText(copy.likes.notice("Meera"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.notices.open })).toHaveAttribute("href", "/photo/p2");
  });

  it("shows a removed photograph's like notice without a link", () => {
    showing([likedRemoved]);
    render(<NotificationList userId="u1" />);
    expect(screen.getByText(copy.likes.notice("Vikram"))).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("words a like notice whose liker's name is not known with the content file's stand-in", () => {
    showing([likedUnnamed]);
    render(<NotificationList userId="u1" />);
    expect(screen.getByText(copy.likes.notice(copy.likes.someone))).toBeInTheDocument();
  });

  it("hands the tap on Mark read to the view-model", async () => {
    showing([unread]);
    render(<NotificationList userId="u1" />);
    await userEvent.setup().click(screen.getByRole("button", { name: copy.notices.markRead }));
    expect(markRead).toHaveBeenCalledWith("n1");
  });

  it("has no accessibility violations", async () => {
    showing([unread, read, liked, likedRemoved]);
    const { container } = render(<NotificationList userId="u1" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
