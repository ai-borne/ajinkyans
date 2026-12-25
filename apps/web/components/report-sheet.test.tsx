import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { REPORT_NOTE_MAX, REPORT_REASONS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ReportSheet } from "./report-sheet";

const reasons = REPORT_REASONS.map((value) => ({ value, label: copy.report.reasons[value] }));

function sheet(over: Partial<ComponentProps<typeof ReportSheet>> = {}) {
  const props: ComponentProps<typeof ReportSheet> = {
    open: true,
    onClose: vi.fn(),
    dialogRef: createRef<HTMLElement>(),
    reasons,
    reason: null,
    onReason: vi.fn(),
    note: "",
    onNote: vi.fn(),
    noteMax: REPORT_NOTE_MAX,
    noteHint: copy.report.noteHint(REPORT_NOTE_MAX),
    busy: false,
    canSend: false,
    sent: false,
    message: null,
    onSend: vi.fn(),
    after: <p>block offer</p>,
    ...over,
  };
  return { props, ...render(<ReportSheet {...props} />) };
}

describe("ReportSheet screen", () => {
  it("is a dialog titled from the content file, offering every reason as a choice under one question", () => {
    sheet();
    const dialog = screen.getByRole("dialog", { name: copy.report.title });
    const group = within(dialog).getByRole("group", { name: copy.report.reasonLegend });
    expect(within(group).getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([...REPORT_REASONS]);
    for (const reason of reasons) expect(within(group).getByRole("radio", { name: reason.label })).not.toBeChecked();
  });

  it("hands the chosen reason and the typed note to the view-model, and shows the chosen one", async () => {
    const user = userEvent.setup();
    const { props } = sheet({ reason: REPORT_REASONS[2] });
    expect(screen.getByRole("radio", { name: reasons[2]!.label })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: reasons[0]!.label }));
    expect(props.onReason).toHaveBeenCalledWith(REPORT_REASONS[0]);
    const note = screen.getByRole("textbox", { name: copy.report.noteLabel });
    expect(note).toHaveAccessibleDescription(copy.report.noteHint(REPORT_NOTE_MAX));
    expect(note).toHaveAttribute("maxlength", String(REPORT_NOTE_MAX));
    await user.type(note, "x");
    expect(props.onNote).toHaveBeenCalledWith("x");
  });

  it("sends only when it can, and says it is sending while busy", async () => {
    const user = userEvent.setup();
    const { props, rerender } = sheet();
    expect(screen.getByRole("button", { name: copy.report.send })).toBeDisabled();
    rerender(<ReportSheet {...props} canSend />);
    await user.click(screen.getByRole("button", { name: copy.report.send }));
    expect(props.onSend).toHaveBeenCalledOnce();
    rerender(<ReportSheet {...props} busy />);
    expect(screen.getByRole("button", { name: copy.report.sending })).toBeDisabled();
  });

  it("says why a report was refused, as an alert", () => {
    sheet({ message: copy.report.dailyLimit });
    expect(screen.getByRole("alert")).toHaveTextContent(copy.report.dailyLimit);
  });

  it("thanks the member once sent, then offers what it is handed (the block) and a Done that closes it", async () => {
    const { props } = sheet({ sent: true });
    expect(screen.getByRole("status")).toHaveTextContent(copy.report.thanks);
    expect(screen.getByRole("status")).toHaveFocus();
    expect(screen.getByText("block offer")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: copy.report.done }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("draws nothing while closed", () => {
    sheet({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has no accessibility violations, on the form and after sending", async () => {
    const { container, props, rerender } = sheet({ message: copy.report.failed });
    expect(await axe(container)).toHaveNoViolations();
    rerender(<ReportSheet {...props} sent />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
