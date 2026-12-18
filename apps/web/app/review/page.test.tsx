import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import ReviewPage from "./page";

// The real page, with only the signed-in viewer, the setting, the redirect and the list (which loads held photographs
// in the browser) made up. A redirect is shown by the page throwing, as the real one does.
let role = "admin";
let captainReview = false;
const redirects: string[] = [];

vi.mock("@/lib/env", () => ({ captainReviewOn: () => captainReview }));
vi.mock("@/lib/viewer", () => ({ requireVouched: async () => ({ profile: { role } }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    redirects.push(path);
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/components/review-list", () => ({ ReviewList: () => <p>held photographs list</p> }));

beforeEach(() => {
  role = "admin";
  captainReview = false;
  redirects.length = 0;
});

async function open() {
  render(await ReviewPage());
}

describe("review page with captain review off (the default)", () => {
  it("shows an admin the held photographs, and says an admin allows them", async () => {
    await open();
    expect(screen.getByRole("heading", { name: copy.review.title })).toBeInTheDocument();
    expect(screen.getByText(copy.review.lede(false))).toBeInTheDocument();
    expect(screen.getByText("held photographs list")).toBeInTheDocument();
  });

  it("sends a captain to the archive on the server, before any held photograph is listed", async () => {
    role = "captain";
    await expect(open()).rejects.toThrow("redirect:/archive");
    expect(redirects).toEqual(["/archive"]);
    expect(screen.queryByText("held photographs list")).not.toBeInTheDocument();
  });

  it("sends an alumnus to the archive", async () => {
    role = "alumnus";
    await expect(open()).rejects.toThrow("redirect:/archive");
  });
});

describe("review page with captain review on", () => {
  beforeEach(() => {
    captainReview = true;
  });

  it("shows an admin and a captain the held photographs, and says a captain or an admin allows them", async () => {
    for (const reviewer of ["admin", "captain"]) {
      role = reviewer;
      const view = render(await ReviewPage());
      expect(screen.getByText(copy.review.lede(true))).toBeInTheDocument();
      expect(screen.getByText("held photographs list")).toBeInTheDocument();
      view.unmount();
    }
  });

  it("still sends an alumnus to the archive", async () => {
    role = "alumnus";
    await expect(open()).rejects.toThrow("redirect:/archive");
  });
});
