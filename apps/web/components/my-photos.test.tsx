import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoreClient } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeFeed } from "@/screen-test/fake-feed";
import { laidOut } from "@/screen-test/photo-layout";
import { MyPhotos } from "./my-photos";
import { SupabaseContext } from "./providers-context";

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

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

function meScreen(rows: unknown[], startAdding = false, canRemove = false) {
  fakeFeed(() => rows);
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={queries}>
      <SupabaseContext.Provider value={signedIn}>
        <MyPhotos owner={owner} role="alumnus" startAdding={startAdding} canRemove={canRemove}>
          <p>{copy.upload.lede}</p>
        </MyPhotos>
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
    render(laidOut("grid", meScreen([row(1, "pending"), row(2, "clear")])));
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("group", { name: copy.likes.actions })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("radio", { name: copy.archive.layouts.single }));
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

  it("opens the upload form in a sheet from the Add button in Me's header, and gives the focus back after", async () => {
    const user = userEvent.setup();
    me([]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const add = screen.getByRole("button", { name: copy.profile.addPhotograph });
    await user.click(add);
    const dialog = await screen.findByRole("dialog", { name: copy.upload.title });
    expect(within(dialog).getByText(copy.upload.lede)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(add).toHaveFocus();
  });

  it("opens the upload sheet straight away when the address asks for it", async () => {
    me([], true);
    expect(await screen.findByRole("dialog", { name: copy.upload.title })).toBeInTheDocument();
  });

  it("offers the tag form in the open photograph's details, and Remove only to someone who may remove it", async () => {
    const user = userEvent.setup();
    const view = me([row(1, "clear")]);
    await user.click(await screen.findByRole("button", { name: copy.archive.alt("21 Jun 1998") }));
    await user.click(screen.getByRole("button", { name: copy.photo.details }));
    const sheet = screen.getByRole("dialog", { name: copy.photo.details });
    expect(within(sheet).getByRole("textbox", { name: copy.photo.tagLabel })).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: copy.photo.remove })).not.toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: copy.post.remove })).toBeInTheDocument();
    view.unmount();
    window.history.replaceState(null, "");
    me([row(1, "clear")], false, true);
    await user.click(await screen.findByRole("button", { name: copy.archive.alt("21 Jun 1998") }));
    await user.click(screen.getByRole("button", { name: copy.photo.details }));
    expect(within(screen.getByRole("dialog", { name: copy.photo.details })).getByRole("button", { name: copy.photo.remove })).toBeInTheDocument();
  });

  it("has a Share button in Me's header that offers the Feed to members but no family link of one's own photographs, and one in the viewer", async () => {
    const user = userEvent.setup();
    me([row(1, "clear")]);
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
