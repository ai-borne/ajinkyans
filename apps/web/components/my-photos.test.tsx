import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoreClient } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeFeed } from "@/screen-test/fake-feed";
import { fakeUploadDoor } from "@/screen-test/fake-upload-door";
import { underTopBar } from "@/screen-test/top-bar";
import { openDetails } from "@/screen-test/viewer-page";
import { MyPhotos } from "./my-photos";
import { SupabaseContext } from "./providers-context";
import { UploadDoorContext } from "./upload-door";

const owner = { id: "11111111-1111-4111-8111-111111111111" };

function row(index: number, status: string) {
  return {
    id: `7d3f5a52-0c2e-4f6e-9a55-${String(index).padStart(12, "0")}`,
    uploader_id: owner.id,
    uploader_username: "Ravi Patil",
    tagged_usernames: [],
    like_count: 0,
    liked_by_me: false,
    capture_year: 1998,
    capture_on: "1998-06-21",
    batch_year: 2001,
    house: null,
    occasion: null,
    occasion_note: null,
    created_at: `2026-12-18T10:00:0${index}+00:00`,
    updated_at: "2026-12-18T11:00:00+00:00",
    width: 400,
    height: 300,
    moderation_status: status,
  };
}

// Signed in, with nothing to read: the photographs come from the app's own server.
const signedIn = {} as CoreClient;

vi.mock("next/navigation", () => ({ usePathname: () => "/me", useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }) }));

const noAdd = { open: false, batchYear: null };

function meScreen(rows: unknown[], add: { open: boolean; batchYear: number | null } = noAdd, canRemove = false) {
  fakeFeed(() => rows);
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={queries}>
      <SupabaseContext.Provider value={signedIn}>
        <MyPhotos owner={owner} role="alumnus" add={add} canRemove={canRemove} />
      </SupabaseContext.Provider>
    </QueryClientProvider>
  );
}

const me = (...screenOf: Parameters<typeof meScreen>) => render(meScreen(...screenOf));

beforeEach(() => {
  window.history.replaceState(null, "");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Me screen", () => {
  it("is titled from the content file and lists the member's own photographs, with no year headings", async () => {
    me([row(1, "clear"), row(2, "clear")]);
    expect(screen.getByRole("heading", { level: 1, name: copy.profile.meTitle })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  });

  it("shows the member's own photographs whole when they choose Single, a held one with its words and nothing to do", async () => {
    render(underTopBar(meScreen([row(1, "pending"), row(2, "clear")])));
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("group", { name: copy.likes.actions })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: copy.archive.showAs(copy.archive.layouts.single) }));
    expect(screen.getAllByText(/^Ravi Patil · Batch 2001$/)).toHaveLength(2);
    expect(screen.getAllByText(copy.archive.waitingForReview)).toHaveLength(1);
    expect(screen.getAllByRole("group", { name: copy.likes.actions })).toHaveLength(1);
  });

  it("marks a held photograph as waiting for review", async () => {
    me([row(1, "pending"), row(2, "clear")]);
    await waitFor(() => expect(screen.getAllByRole("button", { name: new RegExp(copy.archive.waitingForReview) })).toHaveLength(1));
  });

  it("says so, from the content file, when the member has posted nothing yet", async () => {
    me([]);
    expect(await screen.findByText(copy.profile.meEmpty)).toBeInTheDocument();
  });

  it("has no Add button of its own: the floating one is on every tab", async () => {
    me([row(1, "clear")]);
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("button", { name: copy.profile.addPhotograph })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: copy.profile.addPhotograph })).not.toBeInTheDocument();
  });

  it("opens the upload when the address asks for it, once, with the batch the address gives", () => {
    const { door, Door } = fakeUploadDoor();
    const screenOf = (add: { open: boolean; batchYear: number | null }) => <Door>{meScreen([], add)}</Door>;
    const view = render(screenOf({ open: true, batchYear: 2001 }));
    view.rerender(screenOf({ open: true, batchYear: 2001 }));
    expect(door.open.mock.calls).toEqual([[2001]]);
  });

  it("leaves the upload closed when the address does not ask", () => {
    const { door, Door } = fakeUploadDoor();
    render(<Door>{meScreen([])}</Door>);
    expect(door.open).not.toHaveBeenCalled();
  });

  it("shows what was just added at the top, without the member asking", async () => {
    let rows = [row(1, "clear")];
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    fakeFeed(() => rows);
    const Page = ({ added }: { added: number }) => (
      <UploadDoorContext.Provider value={{ ...fakeUploadDoor().door, added }}>
        <QueryClientProvider client={queries}>
          <SupabaseContext.Provider value={signedIn}>
            <MyPhotos owner={owner} role="alumnus" add={noAdd} />
          </SupabaseContext.Provider>
        </QueryClientProvider>
      </UploadDoorContext.Provider>
    );
    const view = render(<Page added={0} />);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
    rows = [row(2, "clear"), row(1, "clear")];
    view.rerender(<Page added={1} />);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
  });

  it("offers the tag form, with who is tagged, in the open photograph's details, and Remove only to someone who may remove it", async () => {
    const user = userEvent.setup();
    const view = me([row(1, "clear")]);
    await user.click(await screen.findByRole("button", { name: copy.archive.alt("21 Jun 1998") }));
    const sheet = await openDetails(user);
    expect(within(sheet).getByRole("textbox", { name: copy.photo.tagLabel })).toBeInTheDocument();
    expect(within(sheet).getByText(copy.photo.taggedNone)).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: copy.photo.remove })).not.toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: copy.post.remove })).toBeInTheDocument();
    view.unmount();
    window.history.replaceState(null, "");
    me([row(1, "clear")], noAdd, true);
    await user.click(await screen.findByRole("button", { name: copy.archive.alt("21 Jun 1998") }));
    expect(within(await openDetails(user)).getByRole("button", { name: copy.photo.remove })).toBeInTheDocument();
  });

  it("has a Share button in the top bar on Me that offers the Feed to members but no family link of one's own photographs, and one in the viewer", async () => {
    const user = userEvent.setup();
    render(underTopBar(meScreen([row(1, "clear")])));
    await user.click(screen.getByRole("button", { name: copy.share.open }));
    const sheet = screen.getByRole("dialog", { name: copy.share.title });
    expect(within(sheet).getByRole("button", { name: copy.share.membersLink })).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: copy.share.familyLink })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: copy.share.whatsappBatch })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(await screen.findByRole("button", { name: copy.archive.alt("21 Jun 1998") }));
    const viewer = screen.getByRole("dialog", { name: copy.archive.alt("21 Jun 1998") });
    expect(within(viewer).getByRole("button", { name: copy.share.open })).toBeInTheDocument();
  });

  it("passes the accessibility check", async () => {
    const { container } = me([row(1, "pending")]);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
    expect(await axe(container)).toHaveNoViolations();
  });
});
