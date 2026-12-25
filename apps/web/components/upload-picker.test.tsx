import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { UPLOAD_ACCEPT } from "@/lib/upload-accept";
import { axe } from "@/screen-test/axe";
import { UploadPicker, type UploadPreview } from "./upload-picker";

function preview(n: number, over: Partial<UploadPreview> = {}): UploadPreview {
  return { id: `${n}:p${n}.jpg`, name: `p${n}.jpg`, previewUrl: `blob:p${n}`, status: "idle", error: null, note: null, canRemove: true, ...over };
}

function draw(props: Partial<Parameters<typeof UploadPicker>[0]> = {}) {
  const onFiles = vi.fn();
  const onRemove = vi.fn();
  const view = render(
    <UploadPicker pickerKey={0} busy={false} previews={[]} onFiles={onFiles} onRemove={onRemove} {...props} />,
  );
  return { ...view, onFiles, onRemove };
}

const three = [preview(1), preview(2), preview(3)];

describe("UploadPicker screen", () => {
  it("offers the choose button, in the words from the content file, and the drop hint", () => {
    draw();
    expect(screen.getByRole("button", { name: copy.upload.pick })).toBeInTheDocument();
    expect(screen.getByText(copy.upload.drop)).toBeInTheDocument();
    expect(screen.getByText(copy.upload.date)).toBeInTheDocument();
  });

  it("gives every remove button a clear label that names the photograph's place in the list", () => {
    draw({ previews: three });
    for (const n of [1, 2, 3]) {
      expect(screen.getByRole("button", { name: `Remove photo ${n}` })).toBeInTheDocument();
      expect(copy.upload.removePhoto(n)).toBe(`Remove photo ${n}`);
    }
  });

  it("keeps the remove button small to look at, with room for a finger", () => {
    draw({ previews: three });
    const button = screen.getByRole("button", { name: copy.upload.removePhoto(3) });
    expect(button).toHaveClass("touch-target");
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("removes just the photograph whose button was pressed", async () => {
    const { onRemove } = draw({ previews: three });
    await userEvent.click(screen.getByRole("button", { name: copy.upload.removePhoto(2) }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledWith("2:p2.jpg");
  });

  it("switches the remove button off for a photograph that can no longer be taken out", () => {
    draw({ previews: [preview(1, { canRemove: false }), preview(2)] });
    expect(screen.getByRole("button", { name: copy.upload.removePhoto(1) })).toBeDisabled();
    expect(screen.getByRole("button", { name: copy.upload.removePhoto(2) })).toBeEnabled();
  });

  it("numbers the labels again from the list as it now stands", () => {
    draw({ previews: [preview(2), preview(3)] });
    expect(screen.getByRole("button", { name: copy.upload.removePhoto(1) })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.upload.removePhoto(3) })).not.toBeInTheDocument();
  });

  it("adds files that are dropped on the picker, and shows the drop is ready while they are over it", () => {
    const { onFiles } = draw();
    const zone = screen.getByRole("group", { name: copy.upload.zoneLabel });
    const file = new File(["x"], "dropped.jpg", { type: "image/jpeg" });
    const transfer = { files: [file], types: ["Files"] };
    fireEvent.dragEnter(zone, { dataTransfer: transfer });
    expect(within(zone).getByText(copy.upload.dropActive)).toBeInTheDocument();
    fireEvent.drop(zone, { dataTransfer: transfer });
    expect(onFiles).toHaveBeenCalledWith([file]);
    expect(within(zone).getByText(copy.upload.drop)).toBeInTheDocument();
  });

  it("takes nothing that is dropped while a send is in progress", () => {
    const { onFiles } = draw({ busy: true, previews: three });
    const zone = screen.getByRole("group", { name: copy.upload.zoneLabel });
    fireEvent.drop(zone, { dataTransfer: { files: [new File(["x"], "late.jpg", { type: "image/jpeg" })], types: ["Files"] } });
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("hands chosen files on, and the file chooser takes the same kinds as dropped ones are held to", async () => {
    const { container, onFiles } = draw();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toHaveAttribute("accept", UPLOAD_ACCEPT);
    expect(input.multiple).toBe(true);
    const file = new File(["x"], "chosen.jpg", { type: "image/jpeg" });
    await userEvent.upload(input, file);
    expect(onFiles).toHaveBeenCalledTimes(1);
  });

  it("switches the choose button and the chooser off while a send is in progress", () => {
    const { container } = draw({ busy: true });
    expect(screen.getByRole("button", { name: copy.upload.pick })).toBeDisabled();
    expect(container.querySelector('input[type="file"]')).toBeDisabled();
  });

  it("says how each photograph went, in the words from the content file", () => {
    draw({
      previews: [
        preview(1, { status: "done" }),
        preview(2, { status: "uploading", note: copy.upload.checking }),
        preview(3, { status: "error", error: "Too big" }),
        preview(4, { status: "error", error: null }),
      ],
    });
    expect(screen.getByText(copy.upload.added)).toBeInTheDocument();
    expect(screen.getByText(copy.upload.checking)).toBeInTheDocument();
    expect(screen.getByText("Too big")).toBeInTheDocument();
    expect(screen.getByText(copy.upload.rowFailed)).toBeInTheDocument();
  });

  it("is styled with the design tokens, and a failed photograph uses the progress failure colour", () => {
    const { container } = draw({ previews: [preview(1, { status: "error", error: "Too big" })] });
    expect(container.innerHTML).not.toMatch(/\b(?:cream|maroon|ink|gold)-\d|\b(?:cream|maroon)-/);
    expect(screen.getByText("Too big")).toHaveClass("text-progress-failed");
    expect(container.querySelector("img")).toHaveClass("border-progress-failed");
  });

  it("shows a plain picture sign in place of a photograph this phone cannot draw, and only of that one", () => {
    const { container } = draw({ previews: [preview(1, { status: "error", error: copy.upload.heic }), preview(2)] });
    expect(container.querySelector("[data-no-preview]")).toBeNull();
    fireEvent.error(container.querySelectorAll("img")[0]!);
    const [cannot, can] = container.querySelectorAll("li");
    expect(cannot!.querySelector("img")).toBeNull();
    const sign = cannot!.querySelector("[data-no-preview]");
    expect(sign).toHaveClass("aspect-square", "border-progress-failed");
    expect(sign!.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(cannot).toHaveTextContent(copy.upload.heic);
    expect(can!.querySelector("img")).not.toBeNull();
  });

  it("has no accessibility violations, empty or with photographs in every state", async () => {
    const empty = draw();
    expect(await axe(empty.container)).toHaveNoViolations();
    empty.unmount();
    const full = draw({
      previews: [preview(1, { status: "done" }), preview(2, { status: "error", error: "Too big" }), preview(3, { canRemove: false })],
    });
    expect(await axe(full.container)).toHaveNoViolations();
  });
});
