import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "@/screen-test/axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { useNotices } from "@/view-models/use-notices";
import { NotificationList } from "./notification-list";

vi.mock("@/view-models/use-notices", () => ({ useNotices: vi.fn() }));

const markRead = vi.fn(() => Promise.resolve());
const unread = { id: "n1", school_number: "1985-042", photo_id: "p1", read_at: null };
const read = { id: "n2", school_number: "1990-007", photo_id: null, read_at: "2026-12-01T00:00:00Z" };

function showing(rows: (typeof unread | typeof read)[], loading = false) {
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

  it("hands the tap on Mark read to the view-model", async () => {
    showing([unread]);
    render(<NotificationList userId="u1" />);
    await userEvent.setup().click(screen.getByRole("button", { name: copy.notices.markRead }));
    expect(markRead).toHaveBeenCalledWith("n1");
  });

  it("has no accessibility violations", async () => {
    showing([unread, read]);
    const { container } = render(<NotificationList userId="u1" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
