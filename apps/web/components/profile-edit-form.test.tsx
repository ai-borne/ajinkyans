import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Profile } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { DiagnosticReport } from "@/lib/diagnostics";
import { SAVE_BAR_HEIGHT } from "@/lib/bar-heights";
import { axe } from "@/screen-test/axe";
import { fakeSupabase, held, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { ProfileEditForm } from "./profile-edit-form";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
const reported = vi.hoisted(() => [] as DiagnosticReport[]);
vi.mock("@/lib/diagnostics", () => ({ deviceDiagnostics: () => ({ report: (report: DiagnosticReport) => void reported.push(report) }) }));

const PROFILE = {
  id: "m1",
  username: "Asha",
  school_number: "1204",
  joining_year: 1991,
  passout_year: 1998,
  junior_house: "nehru",
  senior_house: null,
  girls_hostel: false,
  city: "Satara",
  profession: null,
} as Profile;

function open(profiles: FakeAnswer | (() => FakeAnswer | Promise<FakeAnswer>) = {}) {
  const database = fakeSupabase({ profiles });
  const view = render(<ProfileEditForm profile={PROFILE} />, { wrapper: withProviders(database.client).Providers });
  return { ...view, sent: () => database.asked.filter(([, method]) => method === "update").map(([, , values]) => values) };
}

const save = () => screen.queryByRole("button", { name: copy.profile.save });
const city = () => screen.getByLabelText(copy.profile.city);

beforeEach(() => {
  window.history.replaceState(null, "");
  reported.length = 0;
  for (const mock of [...Object.values(router), ...Object.values(toast)]) mock.mockReset();
});

describe("the bar with Save", () => {
  it("tells the page's styles how tall it is while it is there, so that a message at the bottom comes above it", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(65);
    const told = () => document.documentElement.style.getPropertyValue(SAVE_BAR_HEIGHT);
    const { unmount } = open();
    expect(told()).toBe("");
    await userEvent.setup().type(city(), " by the well");
    expect(save()).toBeInTheDocument();
    expect(told()).toBe("65px");
    unmount();
    expect(told()).toBe("");
  });
});

describe("the profile form in Settings", () => {
  it("tells the phone what the member's own boxes are for, so it can offer to fill them in", () => {
    open();
    expect([copy.profile.username, copy.profile.city, copy.profile.profession].map((label) => screen.getByLabelText(label).getAttribute("autocomplete"))).toEqual([
      "nickname",
      "address-level2",
      "organization-title",
    ]);
  });

  it("is two groups, School and Now, with the locked number as plain text and nothing to type it in", () => {
    open();
    const school = screen.getByRole("group", { name: copy.profile.school });
    const now = screen.getByRole("group", { name: copy.profile.now });
    expect(within(school).getByText(copy.profile.locked("1204"))).toBeInTheDocument();
    for (const label of [copy.profile.joining, copy.profile.passout, copy.profile.junior, copy.profile.senior, copy.profile.hostel]) {
      expect(within(school).getByLabelText(label)).toBeInTheDocument();
    }
    for (const label of [copy.profile.username, copy.profile.city, copy.profile.profession]) expect(within(now).getByLabelText(label)).toBeInTheDocument();
    expect(screen.queryByLabelText(copy.profile.schoolNumber)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("1204")).not.toBeInTheDocument();
  });

  it("shows Save only once something is changed, and takes it away when the change is undone", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const { container } = open();
    expect(save()).not.toBeInTheDocument();
    expect(container.querySelector("[data-unsaved]")).toBeNull();
    await userEvent.type(city(), "!");
    expect(save()).toBeInTheDocument();
    expect(container.querySelector("[data-unsaved]")).not.toBeNull();
    // Once, as the bar comes, and not at every letter.
    expect(scrollIntoView.mock.contexts).toEqual([city()]);
    await userEvent.type(city(), "{Backspace}");
    expect(save()).not.toBeInTheDocument();
  });

  it("sees a change in a house and in the tick box too", async () => {
    open();
    await userEvent.selectOptions(screen.getByLabelText(copy.profile.senior), "karve");
    expect(save()).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(copy.profile.senior), "");
    expect(save()).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(copy.profile.hostel));
    expect(save()).toBeInTheDocument();
  });

  it("sends nothing when nothing changed, even if the form is sent some other way", async () => {
    const { container, sent } = open();
    container.querySelector("form")!.requestSubmit();
    await userEvent.type(screen.getByLabelText(copy.profile.username), "{Enter}");
    expect(sent()).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("sends the change once, never the school number, role or status, then says so and puts Save away", async () => {
    const { sent } = open();
    await userEvent.clear(city());
    await userEvent.type(city(), "Pune");
    await userEvent.click(save()!);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(copy.profile.updated));
    expect(sent()).toEqual([
      { username: "Asha", joining_year: 1991, passout_year: 1998, junior_house: "nehru", senior_house: null, girls_hostel: false, city: "Pune", profession: null },
    ]);
    expect(save()).not.toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // The button that was pressed is gone, so the keyboard and the screen reader are put back on the form.
    expect(document.activeElement?.tagName).toBe("FORM");
    // What was sent is what is saved now: putting the old city back is a change again.
    await userEvent.clear(city());
    await userEvent.type(city(), "Satara");
    expect(save()).toBeInTheDocument();
  });

  it("keeps Save, and what was typed, when the server refuses or the line is lost", async () => {
    for (const answer of [{ error: { code: "XX000", message: "no" } }, "throws"] as const) {
      const { unmount } = open(answer);
      await userEvent.type(city(), " city");
      await userEvent.click(save()!);
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(city()).toHaveValue("Satara city");
      expect(save()).toBeEnabled();
      unmount();
    }
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not send a form with a mistake in it, and says what the mistake is", async () => {
    const { sent } = open();
    await userEvent.clear(screen.getByLabelText(copy.profile.joining));
    await userEvent.type(screen.getByLabelText(copy.profile.joining), "1999");
    await userEvent.click(save()!);
    expect(await screen.findByRole("alert")).not.toBeEmptyDOMElement();
    expect(sent()).toEqual([]);
  });

  it("cannot be sent twice while the first is on its way, and a change made meanwhile is still unsaved after it", async () => {
    const answer = held<FakeAnswer>();
    const { sent } = open(() => answer.promise);
    await userEvent.type(city(), "1");
    await userEvent.click(save()!);
    const saving = screen.getByRole("button", { name: copy.profile.saving });
    expect(saving).toBeDisabled();
    await userEvent.type(city(), "2");
    answer.release({});
    await waitFor(() => expect(save()).toBeInTheDocument());
    expect(sent()).toHaveLength(1);
  });

  it("asks before a link leads away with something unsaved, and stays or goes as the member says", async () => {
    render(<a href="/me">{copy.nav.me}</a>);
    open();
    await userEvent.type(city(), "!");
    await userEvent.click(screen.getByRole("link", { name: copy.nav.me }));
    const question = await screen.findByRole("dialog", { name: copy.profile.unsaved.title });
    await userEvent.click(within(question).getByRole("button", { name: copy.profile.unsaved.stay }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(city()).toHaveValue("Satara!");
    expect(router.replace).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("link", { name: copy.nav.me }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: copy.profile.unsaved.leave }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me"));
    expect(city()).toHaveValue("Satara");
  });

  it("passes the accessibility check, before a change and with the question open", async () => {
    const { container } = open();
    render(<a href="/me">{copy.nav.me}</a>);
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.type(city(), "!");
    await userEvent.click(screen.getByRole("link", { name: copy.nav.me }));
    await screen.findByRole("dialog");
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("what is sent and what goes wrong", () => {
  const typeCity = async (text: string) => {
    const user = userEvent.setup();
    await user.clear(city());
    await user.click(city());
    await user.paste(text);
    await user.click(save()!);
  };

  it("sends a city tidied, and none when nothing can be seen in it", async () => {
    const { sent } = open();
    await typeCity("सातारा\u202E \u{1F3F0}\u200B");
    await typeCity("\u200B");
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()).toEqual([expect.objectContaining({ city: "सातारा \u{1F3F0}" }), expect.objectContaining({ city: null })]);
  });

  it("tells the makers when the database will not have a profile, by its code alone", async () => {
    open({ error: { code: "23514", message: "Asha of Pune" } });
    await typeCity("Pune");
    expect(await screen.findByRole("alert")).toHaveTextContent(copy.profile.check);
    expect(reported).toEqual([{ area: "profile", step: "save", code: "23514" }]);
  });

  it("does not when the name is taken, or the line is down", async () => {
    for (const answer of [{ error: { code: "23505", message: "username" } }, "throws"] as const) {
      const { unmount } = open(answer);
      await typeCity("Pune");
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      unmount();
    }
    expect(reported).toEqual([]);
  });
});
