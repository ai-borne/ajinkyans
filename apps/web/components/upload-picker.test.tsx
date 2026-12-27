import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { UploadPicker, type UploadPreview } from "./upload-picker";

function preview(n: number, over: Partial<UploadPreview> = {}): UploadPreview {
  return { id: `${n}:p${n}.jpg`, name: `p${n}.jpg`, previewUrl: `blob:p${n}`, status: "idle", error: null, note: null, held: false, canRemove: true, ...over };
}

function draw(props: Partial<Parameters<typeof UploadPicker>[0]> = {}) {
  const onChoose = vi.fn();
  const onFiles = vi.fn();
  const onRemove = vi.fn();
  const onCannotDraw = vi.fn();
  const view = render(
    <UploadPicker busy={false} previews={[]} onChoose={onChoose} onFiles={onFiles} onRemove={onRemove} onCannotDraw={onCannotDraw} {...props} />,
  );
  return { ...view, onChoose, onFiles, onRemove, onCannotDraw };
}

const three = [preview(1), preview(2), preview(3)];

describe("UploadPicker screen", () => {
  it("offers the choose button while nothing is chosen, and the drop hint", async () => {
    const { onChoose } = draw();
    expect(screen.getByText(copy.upload.drop)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.upload.pickMore })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: copy.upload.pick }));
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it("has a + after the photographs that are chosen, in place of that button", async () => {
    const { onChoose } = draw({ previews: three });
    expect(screen.queryByRole("button", { name: copy.upload.pick })).not.toBeInTheDocument();
    const more = screen.getByRole("button", { name: copy.upload.pickMore });
    expect(more.closest("li")).toBe(screen.getAllByRole("listitem").at(-1));
    await userEvent.click(more);
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it("offers no more once a post is full", () => {
    const some = (count: number) => Array.from({ length: count }, (_, index) => preview(index + 1));
    draw({ previews: some(MAX_PHOTOS_PER_POST - 1) }).unmount();
    draw({ previews: some(MAX_PHOTOS_PER_POST) });
    expect(screen.queryByRole("button", { name: copy.upload.pickMore })).not.toBeInTheDocument();
    expect(MAX_PHOTOS_PER_POST).toBe(20);
  });

  it("shows small pictures in one row, and never the name of a file", () => {
    const { container } = draw({ previews: three });
    expect(container.querySelector("ul")).toHaveClass("photo-row");
    expect(container.querySelectorAll("li img")).toHaveLength(3);
    expect(container.innerHTML).not.toMatch(/p\d\.jpg/);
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

  it("offers no photographs to choose while a send is in progress", () => {
    draw({ busy: true }).unmount();
    draw({ busy: true, previews: three });
    expect(screen.queryByRole("button", { name: copy.upload.pickMore })).not.toBeInTheDocument();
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
    expect(screen.getByText(copy.upload.problem(3, "Too big"))).toBeInTheDocument();
    expect(screen.getByText(copy.upload.problem(4, copy.upload.rowFailed))).toBeInTheDocument();
  });

  it("is styled with the design tokens, and a failed photograph uses the progress failure colour", () => {
    const { container } = draw({ previews: [preview(1, { status: "error", error: "Too big" })] });
    expect(container.innerHTML).not.toMatch(/\b(?:cream|maroon|ink|gold)-\d|\b(?:cream|maroon)-/);
    expect(screen.getByText(copy.upload.problem(1, "Too big"))).toHaveClass("text-progress-failed");
    expect(container.querySelector("img")).toHaveClass("border-progress-failed");
  });

  it("shows a plain picture sign in place of a photograph this phone cannot draw, and only of that one", () => {
    const { container } = draw({ previews: [preview(1, { status: "error", error: copy.upload.heic }), preview(2)] });
    expect(container.querySelector("[data-no-preview]")).toBeNull();
    fireEvent.error(container.querySelectorAll("img")[0]!);
    const [cannot, can] = container.querySelectorAll("li");
    expect(cannot!.querySelector("img")).toBeNull();
    const sign = cannot!.querySelector("[data-no-preview]");
    expect(sign).toHaveClass("size-full", "border-progress-failed");
    expect(sign!.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText(copy.upload.problem(1, copy.upload.heic))).toBeInTheDocument();
    expect(can!.querySelector("img")).not.toBeNull();
  });

  describe("a photograph this phone cannot draw, once its small copy is made", () => {
    // The last tile is the +.
    const pictures = (container: HTMLElement) => [...container.querySelectorAll("li")].slice(0, -1).map((tile) => tile.querySelector("img")?.getAttribute("src") ?? null);
    const redraw = (view: ReturnType<typeof draw>, previews: UploadPreview[]) =>
      view.rerender(<UploadPicker busy={false} previews={previews} onChoose={vi.fn()} onFiles={vi.fn()} onRemove={vi.fn()} onCannotDraw={view.onCannotDraw} />);

    it("shows the copy in place of the sign, each in its own tile, and says nothing new to a screen reader", async () => {
      const view = draw({ previews: three });
      for (const img of view.container.querySelectorAll("img")) fireEvent.error(img);
      expect(pictures(view.container)).toEqual([null, null, null]);
      const said = view.container.textContent;
      redraw(view, [preview(1, { copyUrl: "blob:copy1" }), preview(2), preview(3, { copyUrl: "blob:copy3" })]);
      expect(pictures(view.container)).toEqual(["blob:copy1", null, "blob:copy3"]);
      expect(view.container.querySelectorAll("[data-no-preview]")).toHaveLength(1);
      expect(view.container.querySelector("img")).toHaveAttribute("alt", "");
      expect(view.container.textContent).toBe(said);
      expect(await axe(view.container)).toHaveNoViolations();
    });

    it("shows a copy that is made again, and the sign when even the copy cannot be drawn", () => {
      const view = draw({ previews: [preview(1, { copyUrl: "blob:first" })] });
      fireEvent.error(view.container.querySelector("img")!);
      expect(pictures(view.container)).toEqual(["blob:first"]);
      redraw(view, [preview(1, { copyUrl: "blob:second" })]);
      expect(pictures(view.container)).toEqual(["blob:second"]);
      fireEvent.error(view.container.querySelector("img")!);
      expect(view.container.querySelector("[data-no-preview]")).not.toBeNull();
    });

    it("says of which photograph it is, once, and says nothing of a copy that cannot be drawn", () => {
      const view = draw({ previews: three });
      fireEvent.error(view.container.querySelectorAll("img")[1]!);
      expect(view.onCannotDraw.mock.calls).toEqual([["2:p2.jpg"]]);
      redraw(view, [preview(1), preview(2, { copyUrl: "blob:copy2" }), preview(3)]);
      fireEvent.error(view.container.querySelectorAll("img")[1]!);
      expect(view.onCannotDraw).toHaveBeenCalledOnce();
    });

    it("leaves a photograph it can draw exactly as it was", () => {
      const view = draw({ previews: [preview(1)] });
      const img = view.container.querySelector("img");
      redraw(view, [preview(1, { copyUrl: "blob:copy1" })]);
      expect(view.container.querySelector("img")).toBe(img);
      expect(pictures(view.container)).toEqual(["blob:p1"]);
    });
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
