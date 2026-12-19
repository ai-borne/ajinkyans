import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { fakeArchive as archive, fakePresentation as presentation, type Archive } from "@/screen-test/fake-archive";
import { ArchiveBrowser } from "./archive-browser";

// The filters are checked against a made-up view-model, so what they draw is exactly what the view-model hands them.
let fake: Archive;
vi.mock("@/view-models/use-archive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/view-models/use-archive")>()),
  useArchive: () => fake,
}));
vi.mock("./family-link", () => ({ FamilyLink: () => <p>family link</p> }));

beforeEach(() => {
  fake = archive();
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(800);
});
afterEach(() => vi.restoreAllMocks());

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
