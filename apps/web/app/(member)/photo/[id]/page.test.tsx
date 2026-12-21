import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import PhotoPage from "./page";

// The real page, with only the signed-in viewer and the photograph's row made up, and the parts tested on their own
// (the picture and the actions) stood in for.
const photoId = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
let detail: unknown;

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not-found");
  },
}));
vi.mock("@/lib/viewer", () => ({
  requireVouched: async () => ({ profile: { id: "u9", role: "alumnus" } }),
}));
vi.mock("@/lib/photo-page", () => ({ loadPhoto: async () => detail }));
vi.mock("@/components/photo-frame", () => ({ PhotoFrame: ({ alt }: { alt: string }) => <p>{`frame: ${alt}`}</p> }));
vi.mock("@/components/photo-manage", () => ({
  PhotoManage: ({ canRemove }: { canRemove: boolean }) => <p>{canRemove ? "tag and remove" : "tag only"}</p>,
}));
vi.mock("@/components/photo-page-actions", () => ({
  PhotoPageActions: ({
    photoId: id,
    role,
    held,
    likes,
    uploader,
  }: {
    photoId: string;
    role: string;
    held: boolean;
    likes: { count: number | null; liked: boolean };
    uploader: { id: string; name: string | null };
  }) => <p>{`action row: ${id} ${role} ${held ? "held" : "clear"} likes ${likes.count}/${likes.liked} by ${uploader.name}`}</p>,
}));

// The page's one read gives the card with the uploader's name, the tagged names and the likes already on it.
function photoDetail(over: Record<string, unknown> = {}) {
  return {
    photo: {
      id: photoId,
      uploader_id: "u1",
      uploader_username: "Meera",
      tagged_usernames: ["Vikram", "Asha"],
      capture_on: "1998-06-21",
      capture_year: 1998,
      batch_year: 2001,
      house: "karve",
      occasion: "sports",
      occasion_note: null,
      held: false,
      width: 4000,
      height: 3000,
      updated_at: null,
      like_count: 3,
      liked_by_me: true,
      ...over,
    },
    canDelete: false,
  };
}

beforeEach(() => {
  detail = photoDetail();
});

async function open() {
  return render(await PhotoPage({ params: Promise.resolve({ id: photoId }) }));
}

describe("Photograph page", () => {
  it("lists the same details as the viewer: the date in words, names only, and who added it", async () => {
    await open();
    const list = screen.getByRole("region", { name: copy.photo.details });
    expect(within(list).getAllByRole("term").map((term) => term.textContent)).toEqual([
      copy.photo.detailLabels.taken,
      copy.photo.detailLabels.batch,
      copy.photo.detailLabels.house,
      copy.photo.detailLabels.occasion,
      copy.photo.detailLabels.tagged,
      copy.photo.detailLabels.uploadedBy,
    ]);
    expect(list).toHaveTextContent("21 Jun 1998");
    expect(list).toHaveTextContent("Asha, Vikram");
    expect(list).not.toHaveTextContent(/School No|\d{4}-\d{2}-\d{2}/);
    expect(screen.getByText(`frame: ${copy.archive.alt("21 Jun 1998")}`)).toBeInTheDocument();
  });

  it("shows the tag form, and the remove button only to someone who may remove the photograph", async () => {
    const first = await open();
    expect(screen.getByText("tag only")).toBeInTheDocument();
    first.unmount();
    detail = { ...photoDetail(), canDelete: true };
    await open();
    expect(screen.getByText("tag and remove")).toBeInTheDocument();
  });

  it("puts the Like and Share row under the picture, for this photograph and the member's role", async () => {
    await open();
    const frame = screen.getByText(/^frame: /);
    const row = screen.getByText(`action row: ${photoId} alumnus clear likes 3/true by Meera`);
    expect(frame.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("tells the row a held photograph is held, so it shows none", async () => {
    detail = photoDetail({ held: true });
    await open();
    expect(screen.getByText(`action row: ${photoId} alumnus held likes 3/true by Meera`)).toBeInTheDocument();
  });

  it("says once, in its fuller note, that a held photograph is waiting for review", async () => {
    detail = photoDetail({ held: true });
    await open();
    expect(screen.getAllByText(copy.archive.waitingForReview)).toHaveLength(1);
  });

  it("gives the action row the likes and the uploader that came with the photograph, and reads nothing more", async () => {
    await open();
    expect(screen.getByText(`action row: ${photoId} alumnus clear likes 3/true by Meera`)).toBeInTheDocument();
  });

  it("is not found when the photograph cannot be read", async () => {
    detail = null;
    await expect(PhotoPage({ params: Promise.resolve({ id: photoId }) })).rejects.toThrow("not-found");
  });

  it("passes the accessibility check", async () => {
    const { container } = await open();
    expect(await axe(container)).toHaveNoViolations();
  });
});
