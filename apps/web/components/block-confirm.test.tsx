import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { BlockConfirm } from "./block-confirm";

function shown(over: Partial<ComponentProps<typeof BlockConfirm>> = {}) {
  const props: ComponentProps<typeof BlockConfirm> = {
    name: "Meera",
    confirming: false,
    busy: false,
    done: false,
    message: null,
    onAsk: vi.fn(),
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    ...over,
  };
  return { props, ...render(<BlockConfirm {...props} />) };
}

describe("BlockConfirm screen", () => {
  it("offers to block the uploader by name, in the content file's words, and hands the tap to the view-model", async () => {
    const { props } = shown();
    expect(screen.getByText(copy.block.offer("Meera"))).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: copy.block.ask("Meera") }));
    expect(props.onAsk).toHaveBeenCalledOnce();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it("asks to confirm, saying what a block does, with Block and Not now", async () => {
    const user = userEvent.setup();
    const { props } = shown({ confirming: true });
    expect(screen.getByText(copy.block.explain)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: copy.block.confirm }));
    expect(props.onConfirm).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: copy.block.cancel }));
    expect(props.onCancel).toHaveBeenCalledOnce();
  });

  it("says it is blocking while busy, and cannot be pressed twice", () => {
    shown({ confirming: true, busy: true });
    expect(screen.getByRole("button", { name: copy.block.blocking })).toBeDisabled();
  });

  it("says when it is done, with no buttons left", () => {
    shown({ done: true, message: copy.block.blocked("Meera") });
    expect(screen.getByRole("status")).toHaveTextContent(copy.block.blocked("Meera"));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says, as an alert, that a refused block was not saved", () => {
    shown({ confirming: true, message: copy.block.failed });
    expect(screen.getByRole("alert")).toHaveTextContent(copy.block.failed);
  });

  it("has no accessibility violations at each step", async () => {
    const { container, props, rerender } = shown();
    expect(await axe(container)).toHaveNoViolations();
    rerender(<BlockConfirm {...props} confirming message={copy.block.failed} />);
    expect(await axe(container)).toHaveNoViolations();
    rerender(<BlockConfirm {...props} done message={copy.block.blocked("Meera")} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("BlockConfirm screen, for the keyboard and a screen reader", () => {
  it("goes to what a block does when it asks, back to the button after Not now, and to what happened once it is done", () => {
    const { props, rerender } = shown();
    expect(document.body).toHaveFocus();
    rerender(<BlockConfirm {...props} confirming />);
    expect(screen.getByText(copy.block.explain)).toHaveFocus();
    rerender(<BlockConfirm {...props} />);
    expect(screen.getByRole("button", { name: copy.block.ask("Meera") })).toHaveFocus();
    rerender(<BlockConfirm {...props} done message={copy.block.blocked("Meera")} />);
    expect(screen.getByRole("status")).toHaveFocus();
  });
});
