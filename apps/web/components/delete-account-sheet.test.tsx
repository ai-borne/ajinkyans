import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { DeleteAccountSheet } from "./delete-account-sheet";

const words = copy.settings.deleteAccount;
const lines = [words.photographs(3), words.likes(12), words.links(1)];

function sheet(over: Partial<ComponentProps<typeof DeleteAccountSheet>> = {}) {
  const props: ComponentProps<typeof DeleteAccountSheet> = {
    open: true,
    onClose: vi.fn(),
    dialogRef: createRef<HTMLElement>(),
    loading: false,
    failed: false,
    lines,
    unsent: null,
    lastAdmin: false,
    typed: "",
    onTyped: vi.fn(),
    turnstile: <p>turnstile check</p>,
    canDelete: false,
    busy: false,
    progress: null,
    message: null,
    onDelete: vi.fn(),
    ...over,
  };
  return { props, ...render(<DeleteAccountSheet {...props} />) };
}

describe("DeleteAccountSheet screen", () => {
  it("is a dialog titled from the content file that warns, then lists what will go with the photographs first", () => {
    sheet();
    const dialog = screen.getByRole("dialog", { name: words.title });
    expect(within(dialog).getByText(words.warning)).toBeInTheDocument();
    const list = within(dialog).getByRole("list", { name: words.listLabel });
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(lines);
    expect(within(dialog).getByText("turnstile check")).toBeInTheDocument();
  });

  it("says which photographs are not sent yet, below what will go, and nothing when there are none", () => {
    const { props, rerender } = sheet();
    expect(screen.queryByText(words.notSent(2))).not.toBeInTheDocument();
    rerender(<DeleteAccountSheet {...props} unsent={words.notSent(2)} />);
    expect(screen.getByText(words.notSent(2))).toBeInTheDocument();
  });

  it("keeps the delete button disabled until the view-model says it can, and hands it every keystroke", async () => {
    const user = userEvent.setup();
    const { props, rerender } = sheet();
    const confirm = screen.getByRole("button", { name: words.confirm });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: words.confirmLabel }), "1");
    expect(props.onTyped).toHaveBeenCalledWith("1");
    await user.click(confirm);
    expect(props.onDelete).not.toHaveBeenCalled();
    rerender(<DeleteAccountSheet {...props} typed="1204" canDelete />);
    expect(screen.getByRole("textbox", { name: words.confirmLabel })).toHaveValue("1204");
    await user.click(screen.getByRole("button", { name: words.confirm }));
    expect(props.onDelete).toHaveBeenCalledTimes(1);
  });

  it("asks for a number on a number pad, with nothing filled in for the member", () => {
    sheet();
    const field = screen.getByRole("textbox", { name: words.confirmLabel });
    expect(field).toHaveAttribute("inputmode", "numeric");
    expect(field).toHaveAttribute("autocomplete", "off");
  });

  it("says it is deleting while busy, and shows what went wrong as an alert", () => {
    sheet({ busy: true, message: words.failed });
    expect(screen.getByRole("button", { name: words.deleting })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(words.failed);
  });

  it("says how many photographs are left while the rounds run, as a polite status, and passes the accessibility check", async () => {
    const { container } = sheet({ busy: true, progress: words.deletingLeft(7) });
    expect(screen.getByRole("status")).toHaveTextContent(words.deletingLeft(7));
    expect(screen.getByRole("button", { name: words.deleting })).toBeDisabled();
    expect(screen.getByRole("button", { name: words.cancel })).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows no status when no rounds are running", () => {
    sheet();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("tells the last admin why they cannot delete, with no way to try", () => {
    sheet({ lastAdmin: true });
    expect(screen.getByText(words.lastAdmin)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: words.confirm })).not.toBeInTheDocument();
    expect(screen.queryByText("turnstile check")).not.toBeInTheDocument();
  });

  it("says it is counting, or that it could not count, and offers no delete until it has", () => {
    const { rerender, props } = sheet({ loading: true, lines: [] });
    expect(screen.getByRole("status")).toHaveTextContent(words.loading);
    expect(screen.queryByRole("button", { name: words.confirm })).not.toBeInTheDocument();
    rerender(<DeleteAccountSheet {...props} loading={false} failed />);
    expect(screen.getByRole("alert")).toHaveTextContent(words.loadFailed);
    expect(screen.queryByRole("button", { name: words.confirm })).not.toBeInTheDocument();
  });

  it("closes from the keep button", async () => {
    const user = userEvent.setup();
    const { props } = sheet();
    await user.click(screen.getByRole("button", { name: words.cancel }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("passes the accessibility check, ready to delete and as the last admin", async () => {
    const { container, rerender, props } = sheet({ typed: "1204", canDelete: true, message: words.failed });
    expect(await axe(container)).toHaveNoViolations();
    rerender(<DeleteAccountSheet {...props} lastAdmin />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
