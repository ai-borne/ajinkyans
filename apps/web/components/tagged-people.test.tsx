import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { SLOW_DOWN_CODE } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { told } from "@/screen-test/fake-diagnostics";
import { fakeSupabase, held, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { PhotoManage } from "./photo-manage";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() }, Toaster: () => null }));

// The tags beside the tag box, with a remove button for the ones this member may take off.
const NUMBER = { id: "t-1204", name: "1204", own: false };
const MINE = { id: "t-mira", name: "Mira", own: true };
const TAGGED = ["1204", "Anil", "Mira"];
const fetchMock = vi.fn();
let removable: FakeAnswer | (() => FakeAnswer);

beforeEach(() => {
  removable = { data: [NUMBER, MINE] };
  vi.clearAllMocks();
  told.forget();
  vi.stubGlobal("fetch", fetchMock.mockReset().mockImplementation(async () => Response.json({ ok: true })));
});
afterEach(() => vi.unstubAllGlobals());

const cross = (name: string) => screen.getByRole("button", { name: copy.photo.removeTag(name) });
const findCross = (name: string) => screen.findByRole("button", { name: copy.photo.removeTag(name) });
const noCross = (name: string) => expect(screen.queryByRole("button", { name: copy.photo.removeTag(name) })).not.toBeInTheDocument();
const line = (names: string[]) => screen.getByText(names.length ? copy.photo.tagged(names) : copy.photo.taggedNone);
const yes = () => screen.getByRole("button", { name: copy.review.removeYes });

function open(tagged: readonly string[] = TAGGED) {
  const { client, asked } = fakeSupabase({}, { removable_tags: () => (typeof removable === "function" ? removable() : removable) });
  const onTagged = vi.fn();
  const { Providers } = withProviders(client);
  const manage = (names: readonly string[], photoId = "photo-1") => <PhotoManage photoId={photoId} tagged={names} onTagged={onTagged} canRemove={false} />;
  const view = render(manage(tagged), { wrapper: Providers });
  return { user: userEvent.setup(), asked, onTagged, container: view.container, readAgain: (names: readonly string[], photoId?: string) => view.rerender(manage(names, photoId)) };
}

describe("the tags a member may remove", () => {
  it("each have a button that says what it does; the others stand there as they did", async () => {
    const { container, asked } = open();
    expect(line(TAGGED)).toBeInTheDocument();
    await findCross("1204");
    expect(cross("Mira")).toBeInTheDocument();
    expect(line(["Anil"])).toBeInTheDocument();
    noCross("Anil");
    expect(asked.filter(([kind]) => kind === "rpc")).toEqual([["rpc", "removable_tags", { p_photo_id: "photo-1" }]]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("are not asked for when nobody is tagged", () => {
    const { asked } = open([]);
    expect(line([])).toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it("have no button when that cannot be read, which is reported without a word about anybody, but not a member who reads too fast", async () => {
    const error = { code: "XX000", message: "Mira" };
    removable = { error };
    open();
    await waitFor(() => expect(told.reports).toEqual([{ area: "tags", step: "removable", error }]), { timeout: 4_000 });
    expect(line(TAGGED)).toBeInTheDocument();
    told.forget();
    removable = { error: { code: SLOW_DOWN_CODE } };
    const { asked } = open(["Lata"]);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(told.reports).toEqual([]);
  });
});

describe("removing a tag", () => {
  it("asks first, and the tag stands there until the answer", async () => {
    const { user, container } = open();
    await user.click(await findCross("1204"));
    expect(screen.getByText(copy.photo.removeTagAsk("1204"))).toHaveFocus();
    expect(line(["1204", "Anil"])).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("says to a member about their own tag that nobody else can put it back", async () => {
    const { user } = open();
    await user.click(await findCross("Mira"));
    expect(screen.getByText(copy.photo.removeOwnTagAsk)).toBeInTheDocument();
    expect(screen.queryByText(copy.photo.removeTagAsk("Mira"))).not.toBeInTheDocument();
  });

  it("removes nothing when they change their mind, and gives the focus back to the button", async () => {
    const { user } = open();
    await user.click(await findCross("1204"));
    await user.click(screen.getByRole("button", { name: copy.review.cancel }));
    expect(cross("1204")).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("works from the keyboard: the tag goes at once, that is said, the focus stays with the names, and the lists are read again", async () => {
    const { user, onTagged, readAgain } = open();
    (await findCross("1204")).focus();
    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(copy.photo.tagRemoved));
    const [path, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect([path, init.method, JSON.parse(String(init.body))]).toEqual(["/api/v1/photos/photo-1/tags", "DELETE", { tagId: NUMBER.id }]);
    noCross("1204");
    expect(line(["Anil"])).toHaveFocus();
    expect(cross("Mira")).toBeInTheDocument();
    expect(onTagged).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    readAgain(["Anil", "Mira"]);
    expect(line(["Anil"])).toBeInTheDocument();
  });

  it("shows it again if somebody has added it since", async () => {
    const { user, readAgain } = open(["1204"]);
    await user.click(await findCross("1204"));
    removable = { data: [] };
    await user.click(yes());
    await waitFor(() => expect(line([])).toBeInTheDocument());
    readAgain([]);
    readAgain(["1204"]);
    expect(line(["1204"])).toBeInTheDocument();
  });

  it("does not bring back a number this member added and then took off, once the photograph has been read again both times", async () => {
    const { user, readAgain } = open([]);
    removable = { data: [NUMBER] };
    fetchMock.mockImplementation(async () => Response.json({ saved: ["1204"], skipped: [] }));
    await user.type(screen.getByRole("textbox", { name: copy.photo.tagLabel }), "1204");
    await user.click(screen.getByRole("button", { name: copy.photo.tag }));
    readAgain(["1204"]);
    fetchMock.mockImplementation(async () => Response.json({ ok: true }));
    await user.click(await findCross("1204"));
    removable = { data: [] };
    await user.click(yes());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(copy.photo.tagRemoved));
    readAgain([]);
    expect(line([])).toBeInTheDocument();
  });

  it("can be pressed once only while it is on its way", async () => {
    const { user } = open();
    const { promise, release } = held<Response>();
    fetchMock.mockImplementation(() => promise);
    await user.click(await findCross("1204"));
    await user.click(yes());
    expect(yes()).toBeDisabled();
    expect(cross("Mira")).toBeDisabled();
    release(Response.json({ ok: true }));
    await waitFor(() => expect(cross("Mira")).toBeEnabled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the server refused, in its own words", async () => Response.json({ error: "Too many" }, { status: 429 }), "Too many", 0],
    ["a block page came back", async () => new Response("<html>blocked</html>", { status: 403 }), copy.photo.tagRemoveFailed, 0],
    ["an answer that does not say it is gone", async () => new Response("<html></html>"), copy.photo.tagRemoveFailed, 0],
    ["the connection dropped", async () => Promise.reject(new TypeError("Failed to fetch")), copy.photo.tagRemoveFailed, 1],
  ])("never fails silently, and the tag stays: %s", async (_case, answer, words, reports) => {
    fetchMock.mockImplementation(answer);
    const { user, onTagged } = open();
    await user.click(await findCross("1204"));
    await user.click(yes());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(words));
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(cross("1204")).toHaveFocus());
    expect(onTagged).not.toHaveBeenCalled();
    expect(told.reports.map(({ area, step }) => [area, step])).toEqual(Array.from({ length: reports }, () => ["tags", "remove"]));
  });

  it("does not carry a question, or a removal, over to the next photograph", async () => {
    const { user, readAgain } = open();
    await user.click(await findCross("1204"));
    await user.click(yes());
    await waitFor(() => expect(cross("Mira")).toBeEnabled());
    await user.click(cross("Mira"));
    removable = { data: [] };
    readAgain(TAGGED, "photo-2");
    expect(line(TAGGED)).toBeInTheDocument();
    expect(screen.queryByText(copy.photo.removeOwnTagAsk)).not.toBeInTheDocument();
    expect(within(document.body).queryAllByRole("button", { name: copy.review.removeYes })).toEqual([]);
  });
});
