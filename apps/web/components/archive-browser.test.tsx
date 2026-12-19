import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupPhotographsByCaptureYear, type PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { archiveTileGroups } from "@/view-models/archive-tiles";
import { memberImages } from "@/view-models/photo-images";
import type { useArchive } from "@/view-models/use-archive";
import { ArchiveBrowser } from "./archive-browser";

type Archive = ReturnType<typeof useArchive>;

// The browser is checked against a made-up view-model, so what it draws is exactly what the view-model hands it.
let fake: Archive;
vi.mock("@/view-models/use-archive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/view-models/use-archive")>()),
  useArchive: () => fake,
}));
vi.mock("./family-link", () => ({ FamilyLink: () => <p>family link</p> }));

const idOf = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;
const updatedAt = "2026-12-18T10:00:00.123456+00:00";

function photo(n: number, over: Partial<PhotoCard> = {}): PhotoCard {
  return {
    id: idOf(n),
    uploader_id: "u1",
    uploader_username: "Asha",
    uploader_school_number: "1001",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve",
    occasion: "sports",
    occasion_note: null,
    created_at: "2021-01-01T00:00:00Z",
    tagged_usernames: [],
    updated_at: updatedAt,
    width: 4000,
    height: 3000,
    ...over,
  };
}

const photos = [
  photo(1, { capture_on: "2001-05-01" }),
  photo(2, { capture_on: "2001-02-01" }),
  photo(3, { capture_on: "1998-06-21" }),
  photo(4, { capture_on: null, capture_year: null, width: null, height: null }),
];

function presentation(over: Partial<Archive["presentation"]> = {}): Archive["presentation"] {
  return {
    mode: "browse",
    showFilters: true,
    showFamilyLink: true,
    moreOpen: false,
    initialBatch: 2001,
    empty: null,
    invite: null,
    addLabel: null,
    uploadHref: "/me?add=1&batch=2001",
    ...over,
  };
}

function archive(over: Partial<Archive> = {}): Archive {
  return {
    client: {} as Archive["client"],
    presentation: presentation(),
    blocked: null,
    lockedBatch: false,
    batchYear: 2001,
    scope: "yours",
    decades: [1990, 2000],
    decade: "",
    house: "",
    occasion: "",
    schoolNumber: "",
    groups: archiveTileGroups(groupPhotographsByCaptureYear(photos), memberImages),
    imagesFor: memberImages,
    loading: false,
    error: null,
    canLoadMore: false,
    setScope: vi.fn(),
    toggleMore: vi.fn(),
    setDecade: vi.fn(),
    setHouse: vi.fn(),
    setOccasion: vi.fn(),
    setSchoolNumber: vi.fn(),
    loadMore: vi.fn(),
    openPhotograph: vi.fn(),
    closePhotograph: vi.fn(),
    previousPhotograph: vi.fn(),
    nextPhotograph: vi.fn(),
    hasPrevious: false,
    hasNext: false,
    openPhoto: null,
    ...over,
  };
}

beforeEach(() => {
  fake = archive();
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(800);
});
afterEach(() => vi.restoreAllMocks());

describe("ArchiveBrowser year groups", () => {
  it("shows a heading for each year, then that year's photographs, in the order the view-model gave", () => {
    render(<ArchiveBrowser />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["2001", "1998", copy.undated]);
    const counts = screen.getAllByRole("list").map((list) => within(list).getAllByRole("listitem").length);
    expect(counts).toEqual([2, 1, 1]);
  });

  it("draws exactly the photographs it is given, and no others", () => {
    fake = archive({ groups: archiveTileGroups(groupPhotographsByCaptureYear(photos.slice(0, 2)), memberImages) });
    render(<ArchiveBrowser />);
    const sources = screen.getAllByRole("img").map((image) => image.getAttribute("src"));
    expect(sources).toHaveLength(2);
    expect(sources.join(" ")).toContain(idOf(1));
    expect(sources.join(" ")).toContain(idOf(2));
    expect(sources.join(" ")).not.toContain(idOf(3));
  });

  it("loads only thumbnails for the tiles", () => {
    render(<ArchiveBrowser />);
    for (const image of screen.getAllByRole("img")) expect(image.getAttribute("src")).toMatch(/\/image\/thumb/);
  });

  it("opens a photograph when its tile is pressed", async () => {
    render(<ArchiveBrowser />);
    await userEvent.setup().click(screen.getAllByRole("button", { name: copy.archive.alt("2001-05-01") })[0]!);
    expect(fake.openPhotograph).toHaveBeenCalledWith(idOf(1));
  });

  it("offers more photographs when there are more", async () => {
    fake = archive({ canLoadMore: true });
    render(<ArchiveBrowser />);
    await userEvent.setup().click(screen.getByRole("button", { name: copy.archive.loadMore }));
    expect(fake.loadMore).toHaveBeenCalledTimes(1);
  });
});

describe("ArchiveBrowser filters", () => {
  it("shows the family link and the filters when there are photographs", () => {
    render(<ArchiveBrowser />);
    expect(screen.getByText("family link")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.archive.yourBatch })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: copy.archive.allYears })).toHaveAttribute("aria-pressed", "false");
  });

  it("passes the visitor's choices on to the view-model", async () => {
    render(<ArchiveBrowser />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: copy.archive.allYears }));
    expect(fake.setScope).toHaveBeenCalledWith("all");
    await user.click(screen.getByRole("button", { name: copy.archive.moreFilters }));
    expect(fake.toggleMore).toHaveBeenCalledTimes(1);
  });

  it("shows the decade, house, occasion and school number filters when more filters are open", async () => {
    fake = archive({ presentation: presentation({ moreOpen: true }) });
    render(<ArchiveBrowser />);
    await userEvent.setup().selectOptions(screen.getByRole("combobox", { name: copy.archive.decade }), "1990");
    expect(fake.setDecade).toHaveBeenCalledWith("1990");
    expect(screen.getByRole("combobox", { name: copy.archive.house })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: copy.archive.occasion })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: copy.archive.schoolNumber })).toBeInTheDocument();
  });

  it("hides the 'your batch' choice when the batch is fixed by the page", () => {
    fake = archive({ lockedBatch: true });
    render(<ArchiveBrowser presetBatch={2001} />);
    expect(screen.queryByRole("button", { name: copy.archive.yourBatch })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.archive.allYears })).not.toBeInTheDocument();
  });
});

describe("ArchiveBrowser empty states", () => {
  it("invites the visitor to add the first photograph when the archive is empty, with no filters in the way", () => {
    fake = archive({
      groups: [],
      presentation: presentation({
        mode: "invite",
        showFilters: false,
        showFamilyLink: false,
        invite: copy.archive.invite,
        addLabel: copy.profile.addPhotograph,
      }),
    });
    render(<ArchiveBrowser />);
    expect(screen.getByText(copy.archive.invite)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.profile.addPhotograph })).toHaveAttribute("href", "/me?add=1&batch=2001");
    expect(screen.queryByRole("button", { name: copy.archive.allYears })).not.toBeInTheDocument();
    expect(screen.queryByText("family link")).not.toBeInTheDocument();
  });

  it("keeps the filters, so they can be changed back, when a filter matches nothing", () => {
    fake = archive({
      groups: [],
      presentation: presentation({ mode: "filtered-empty", empty: copy.archive.empty }),
    });
    render(<ArchiveBrowser />);
    expect(screen.getByText(copy.archive.empty)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.archive.allYears })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("ArchiveBrowser waiting and failing", () => {
  it("shows soft placeholder boxes, announced as loading, while the archive is first loading", () => {
    fake = archive({ blocked: "loading", groups: [] });
    render(<ArchiveBrowser />);
    expect(screen.getByRole("status")).toHaveTextContent(copy.archive.loading);
  });

  it("says in words that the photographs could not load", () => {
    fake = archive({ blocked: "error", error: copy.archive.loadFailed, groups: [] });
    render(<ArchiveBrowser />);
    expect(screen.getByText(copy.archive.loadFailed)).toBeInTheDocument();
  });

  it("says what is missing when the archive cannot reach its database", () => {
    fake = archive({ client: null });
    render(<ArchiveBrowser />);
    expect(screen.getByText(copy.archive.missingKeys)).toBeInTheDocument();
  });
});

describe("ArchiveBrowser accessibility", () => {
  const states: [string, () => Archive][] = [
    ["with photographs", () => archive()],
    ["with more filters open", () => archive({ presentation: presentation({ moreOpen: true }) })],
    ["loading more", () => archive({ loading: true })],
    ["loading for the first time", () => archive({ blocked: "loading", groups: [] })],
    [
      "empty, inviting the first photograph",
      () =>
        archive({
          groups: [],
          presentation: presentation({ mode: "invite", showFilters: false, invite: copy.archive.invite, addLabel: copy.profile.addPhotograph }),
        }),
    ],
    ["with a filter that matches nothing", () => archive({ groups: [], presentation: presentation({ mode: "filtered-empty", empty: copy.archive.empty }) })],
    ["after a failed load", () => archive({ blocked: "error", error: copy.archive.loadFailed, groups: [] })],
  ];

  it.each(states)("has no accessibility violations %s", async (_name, build) => {
    fake = build();
    const { container } = render(<ArchiveBrowser />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
