import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { profileRoles } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import ReviewPage from "./page";

// The real page, with only the signed-in viewer, the redirect and the list (which loads held photographs in the browser)
// made up. A redirect is shown by the page throwing, as the real one does.
let role = "admin";
const redirects: string[] = [];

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
  redirects.length = 0;
});

async function open() {
  render(await ReviewPage());
}

describe("review page", () => {
  it("shows an admin the held photographs, and says an admin allows them", async () => {
    await open();
    expect(screen.getByRole("heading", { name: copy.review.title })).toBeInTheDocument();
    expect(screen.getByText(copy.review.lede)).toBeInTheDocument();
    expect(screen.getByText("held photographs list")).toBeInTheDocument();
  });

  it("sends every other role to the Feed on the server, a former batch role included, before anything is listed", async () => {
    for (const other of profileRoles.filter((value) => value !== "admin")) {
      role = other;
      redirects.length = 0;
      await expect(open()).rejects.toThrow("redirect:/archive");
      expect(redirects).toEqual(["/archive"]);
      expect(screen.queryByText("held photographs list")).not.toBeInTheDocument();
    }
  });

  it("sends a role it does not know to the Feed too", async () => {
    role = "founder";
    await expect(open()).rejects.toThrow("redirect:/archive");
  });
});
