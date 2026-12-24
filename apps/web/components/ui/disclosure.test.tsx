import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { Disclosure } from "./disclosure";
import { Select } from "./select";

const more = (
  <Disclosure label={copy.upload.details}>
    <p>{copy.upload.note}</p>
  </Disclosure>
);

it("opens and closes what it holds from its one line", async () => {
  const { container } = render(more);
  const line = screen.getByText(copy.upload.details);
  const held = container.querySelector("details")!;
  expect(held).not.toHaveAttribute("open");
  await userEvent.click(line);
  expect(held).toHaveAttribute("open");
  expect(held).toContainElement(screen.getByText(copy.upload.note));
  await userEvent.click(line);
  expect(held).not.toHaveAttribute("open");
});

it("has the same arrow as a list to choose from, so both read as something that opens", () => {
  const { container } = render(
    <>
      {more}
      <Select aria-label={copy.upload.house} />
    </>,
  );
  const [arrow, listArrow] = [container.querySelector("summary svg")!, container.querySelector("select + svg")!];
  expect(arrow.innerHTML).toBe(listArrow.innerHTML);
  for (const drawn of [arrow, listArrow]) {
    expect(drawn).toHaveClass("size-5", "text-text-muted");
    expect(drawn).toHaveAttribute("aria-hidden", "true");
  }
});

it("turns the arrow only while it is open, and without movement for people who ask for less", () => {
  const { container } = render(more);
  expect(container.querySelector("details")).toHaveClass("group");
  expect(container.querySelector("summary svg")).toHaveClass("group-open:rotate-180", "motion-safe:transition-transform");
});

it("is tall enough for a finger, and passes the accessibility check open and closed", async () => {
  const { container } = render(more);
  expect(container.querySelector("summary")).toHaveClass("min-h-touch");
  expect(await axe(container)).toHaveNoViolations();
  await userEvent.click(screen.getByText(copy.upload.details));
  expect(await axe(container)).toHaveNoViolations();
});
