import { render, screen } from "@testing-library/react";
import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeService } from "@/screen-test/fake-service";
import SharedPage from "./page";

// The family view, as a visitor with no account sees it: what is shared and who shared it at the top, the photographs,
// and the Join line at the end. The grid is tested on its own; here it is stood in for.
const hash = "ab".repeat(32);
let cookie: string | null;
let header: unknown[];

vi.mock("@/lib/family-cookie-server", () => ({ readShareCookie: async () => cookie }));
vi.mock("@/lib/family-service", () => ({ familyService: () => fakeService((query) => (query.rpc === "share_link_header" ? { data: header } : { data: null })).client }));
vi.mock("@/components/shared-gallery", () => ({ SharedGallery: () => <p>shared photographs</p> }));

beforeEach(() => {
  cookie = hash;
  header = [{ sharer_username: "Ravi", sharer_passout_year: 1998, kind: "batch", batch_year: 1995 }];
});

async function open(notice?: string) {
  return render(await SharedPage({ searchParams: Promise.resolve(notice ? { notice } : {}) }));
}

describe("Shared page", () => {
  it("shows what is shared and who shared it, from the content file, then the photographs, then the Join line", async () => {
    const { container } = await open();
    expect(screen.getByRole("heading", { level: 1, name: copy.shared.batchTitle(1995) })).toBeInTheDocument();
    expect(screen.getByText(copy.shared.sharedBy("Ravi", 1998))).toBeInTheDocument();
    expect(screen.getByText("shared photographs")).toBeInTheDocument();
    const join = screen.getByRole("link", { name: copy.shared.join });
    expect(join).toHaveAttribute("href", "/");
    expect(join.closest("p")).toHaveTextContent(`${copy.shared.joinAsk} ${copy.shared.join}`);
    const text = container.textContent ?? "";
    expect(text.indexOf(copy.shared.sharedBy("Ravi", 1998))).toBeLessThan(text.indexOf("shared photographs"));
    expect(text.indexOf("shared photographs")).toBeLessThan(text.indexOf(copy.shared.joinAsk));
  });

  it("offers a visitor nothing a member does: no like, report, upload, share or member page", async () => {
    await open();
    for (const name of [copy.likes.like, copy.report.open, copy.profile.addPhotograph, copy.share.open]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("link", { name: copy.nav.directory })).not.toBeInTheDocument();
  });

  it("says the link has ended (revoked, expired or unknown) and still offers to Join, with no photographs", async () => {
    header = [];
    await open();
    expect(screen.getByText(copy.shared.ended(SHARE_LINK_HOURS))).toBeInTheDocument();
    expect(screen.queryByText("shared photographs")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.shared.join })).toHaveAttribute("href", "/");
  });

  it("asks for the link when there is no cookie, and says to wait after too many wrong guesses", async () => {
    cookie = null;
    const view = await open();
    expect(screen.getByText(copy.shared.useLink)).toBeInTheDocument();
    view.unmount();
    await open("limited");
    expect(screen.getByText(apiErrors.familyLinkLimited)).toBeInTheDocument();
  });

  it("passes the accessibility check, open and ended", async () => {
    const shown = await open();
    expect(await axe(shown.container)).toHaveNoViolations();
    shown.unmount();
    header = [];
    const ended = await open("ended");
    expect(screen.getByRole("heading", { level: 1, name: copy.shared.title })).toBeInTheDocument();
    expect(await axe(ended.container)).toHaveNoViolations();
  });
});
