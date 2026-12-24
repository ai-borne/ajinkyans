import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { copy } from "@/content/copy";
import Loading from "@/app/(member)/photo/[id]/loading";
import { MEMBER_PATHS } from "@/lib/member-nav";
import { axe } from "@/screen-test/axe";
import { PhotoPageTop } from "./photo-page-top";

it("gives a photograph's page a title for those who hear it, unseen because the picture is the page, and the way back", async () => {
  const { container } = render(<main><PhotoPageTop /></main>);
  expect(screen.getByRole("heading", { level: 1, name: copy.meta.photo })).toHaveClass("sr-only");
  expect(screen.getByRole("link", { name: copy.photo.back })).toHaveAttribute("href", MEMBER_PATHS.feed);
  expect(await axe(container)).toHaveNoViolations();
});

it("is in the page's outline too, so nothing arrives late above the picture", () => {
  render(<Loading />);
  expect(screen.getByRole("heading", { level: 1, name: copy.meta.photo })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: copy.photo.back })).toBeInTheDocument();
});
