import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import type { UploadStore } from "@/lib/upload-store";
import { axe } from "@/screen-test/axe";
import { withProviders } from "@/screen-test/fake-supabase";
import { fakeUnsentDevice } from "@/screen-test/fake-unsent-device";
import { copiesOf, photo, stubUploadEnvironment } from "@/view-models/upload-hook-fixtures";
import { StatusRibbon } from "./status-ribbon";
import { useUploadDoor } from "./upload-door";
import { UploadFab } from "./upload-fab";
import { UploadHost, UploadsOf } from "./upload-host";

// The member layout with its band, its floating button and the upload over whatever page is open. The upload is the real one; only the
// server, the resizer and Cloudflare's widget are made up.
const MEMBER = "11111111-1111-4111-8111-111111111111";

// The address, which a test changes as the member would.
const address = vi.hoisted(() => {
  const watchers = new Set<() => void>();
  const watch = (changed: () => void) => {
    watchers.add(changed);
    return () => void watchers.delete(changed);
  };
  return { at: "/archive", watch, watchers };
});
function goTo(path: string) {
  address.at = path;
  for (const changed of address.watchers) changed();
}
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return { usePathname: () => useSyncExternalStore(address.watch, () => address.at), useRouter: () => ({ refresh: vi.fn() }) };
});
const told = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast: { success: (words: string) => told.success(words), error: (words: string) => told.error(words) } }));
vi.mock("@/components/providers", () => ({ useSupabase: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));
vi.mock("@/lib/capture-day", () => ({ captureDayOf: async () => null, fetchDateReader: vi.fn() }));
let store: UploadStore;
vi.mock("@/lib/upload-store", async (original) => ({ ...(await original<object>()), uploadStore: () => store }));
const widgets: Record<string, unknown>[] = [];
vi.mock("./turnstile-field", async () => {
  const { useEffect } = await import("react");
  return {
    TurnstileField: (props: { onReady: (widget: object) => void; onToken: (token: string) => void }) => {
      const { onReady, onToken } = props;
      widgets.push(props);
      useEffect(() => onReady({ execute: () => queueMicrotask(() => onToken("token")), reset: () => undefined }), [onReady, onToken]);
      return <div data-check="" />;
    },
  };
});

// A page that asks for the sheet as it arrives, as Me does for ?add=1.
function Asking() {
  const { open } = useUploadDoor();
  useEffect(() => open(null), [open]);
  return null;
}
function Added() {
  return <output>{useUploadDoor().added}</output>;
}
function App() {
  const at = usePathname();
  return (
    <UploadHost siteKey="site-key">
      <UploadsOf memberId={MEMBER} />
      <StatusRibbon />
      <main key={at}>{at.endsWith("?add") ? <Asking /> : at}</main>
      <Added />
      <UploadFab />
    </UploadHost>
  );
}

let env: ReturnType<typeof stubUploadEnvironment>;
let failNames: string[];
beforeEach(() => {
  window.history.replaceState(null, "");
  address.at = "/archive";
  failNames = [];
  widgets.length = 0;
  store = fakeUnsentDevice().open();
  env = stubUploadEnvironment(() => failNames);
  vi.mocked(resizePhoto).mockImplementation(async (file) => copiesOf(file));
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const openApp = () => ({ user: userEvent.setup(), ...render(<App />, { wrapper: withProviders(null).Providers }) });
const dialog = () => screen.getByRole("dialog", { name: copy.upload.title });
const openSheet = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("link", { name: copy.profile.addPhotograph }));
  return within(dialog());
};
const choose = (user: ReturnType<typeof userEvent.setup>, names: string[]) =>
  user.upload(dialog().querySelector<HTMLInputElement>('input[type="file"]')!, names.map((name) => photo(name)));
const closeSheet = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
};
const band = () => screen.getAllByRole("status")[0]!;

describe("the upload, over whatever page is open", () => {
  it("goes on when the sheet is closed and the member changes tabs, and the band says how far it is", async () => {
    env.hold();
    const { user } = openApp();
    const sheet = await openSheet(user);
    await choose(user, ["a.jpg", "b.jpg", "c.jpg"]);
    await user.click(sheet.getByRole("button", { name: copy.upload.submit }));
    await waitFor(() => expect(env.sent).toHaveLength(2));
    await closeSheet(user);
    expect(band()).toHaveTextContent(copy.status.adding(1, 3));
    act(() => goTo("/settings"));
    expect(screen.queryByRole("link", { name: copy.profile.addPhotograph })).not.toBeInTheDocument();
    env.release();
    await waitFor(() => expect(env.saved().sort()).toEqual(["a.jpg", "b.jpg", "c.jpg"]));
    await waitFor(() => expect(told.success.mock.calls).toEqual([[copy.upload.addedManyArchive(3)]]));
    expect(band()).toBeEmptyDOMElement();
  });

  it("shows the same upload when the sheet is opened again, with the words that were typed", async () => {
    env.hold();
    const { user } = openApp();
    let sheet = await openSheet(user);
    await choose(user, ["a.jpg"]);
    await user.type(sheet.getByRole("textbox", { name: copy.upload.batch }), "1998");
    await user.click(sheet.getByRole("button", { name: copy.upload.submit }));
    await waitFor(() => expect(env.sent).toHaveLength(1));
    await closeSheet(user);
    act(() => goTo("/batch/2001"));
    sheet = await openSheet(user);
    expect(sheet.getAllByRole("listitem")).toHaveLength(1);
    expect(sheet.getByRole("textbox", { name: copy.upload.batch })).toHaveValue("1998");
    expect(sheet.getByRole("button", { name: copy.upload.busy })).toBeDisabled();
  });

  it("fills in the batch on screen, and nothing on the Feed", async () => {
    const { user } = openApp();
    expect((await openSheet(user)).getByRole("textbox", { name: copy.upload.batch })).toHaveValue("");
    await closeSheet(user);
    act(() => goTo("/batch/2001"));
    expect((await openSheet(user)).getByRole("textbox", { name: copy.upload.batch })).toHaveValue("2001");
  });

  it("closes the sheet when a link in it leads to another page", async () => {
    const { user } = openApp();
    await openSheet(user);
    act(() => goTo("/photo/abc"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens over a page whose address asks for it, though the member came there from another one", async () => {
    openApp();
    act(() => goTo("/me?add"));
    expect(dialog()).toBeInTheDocument();
  });

  it("says that it is done in the sheet if that is open, and takes the member to the top of the Feed they are already on", async () => {
    const { user } = openApp();
    const sheet = await openSheet(user);
    await choose(user, ["a.jpg", "b.jpg"]);
    await user.click(sheet.getByRole("button", { name: copy.upload.submit }));
    const link = await sheet.findByRole("link", { name: copy.upload.viewArchive });
    expect(told.success).not.toHaveBeenCalled();
    expect(screen.getByText("1", { selector: "output" })).toBeInTheDocument();
    await user.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 })));
    expect(screen.getByText("2", { selector: "output" })).toBeInTheDocument();
  });

  it("leads back to the photographs that were not sent, from any tab", async () => {
    failNames = ["a.jpg"];
    const { user } = openApp();
    const sheet = await openSheet(user);
    await choose(user, ["a.jpg"]);
    await user.click(sheet.getByRole("button", { name: copy.upload.submit }));
    await sheet.findByRole("button", { name: copy.upload.retry(1) });
    await closeSheet(user);
    act(() => goTo("/settings"));
    expect(band()).toHaveTextContent(copy.status.notSent(1));
    await user.click(within(band()).getByRole("button", { name: copy.status.show }));
    failNames = [];
    await user.click(within(dialog()).getByRole("button", { name: copy.upload.retry(1) }));
    await waitFor(() => expect(env.saved()).toEqual(["a.jpg"]));
  });
});

describe("Cloudflare's bot check", () => {
  it("is not on any page until a photograph is chosen, and then outside the sheet, so closing that does not end it", async () => {
    const { user, container } = openApp();
    await openSheet(user);
    expect(widgets).toHaveLength(0);
    await choose(user, ["a.jpg"]);
    await waitFor(() => expect(container.querySelectorAll("[data-check]").length).toBeGreaterThan(0));
    expect(dialog().querySelector("[data-check]")).toBeNull();
    // One place between them, so whichever has something to ask, it is asked there.
    expect(new Set([...container.querySelectorAll("[data-check]")].map((check) => check.parentElement)).size).toBe(1);
    for (const { action, execution, appearance, keepTrying } of widgets) expect([action, execution, appearance, keepTrying]).toEqual(["upload", "execute", "interaction-only", true]);
  });

  it("closes the sheet when it has something to ask, so that it can be reached", async () => {
    env.hold();
    const { user } = openApp();
    const sheet = await openSheet(user);
    await choose(user, ["a.jpg"]);
    await user.click(sheet.getByRole("button", { name: copy.upload.submit }));
    act(() => (widgets.at(-1)!.onAsking as () => void)());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(band()).toHaveTextContent(copy.status.adding(1, 1));
  });
});

describe("the Add button in the sheet", () => {
  it("stays in view under what scrolls, and sends the form", async () => {
    const { user } = openApp();
    const sheet = await openSheet(user);
    const add = sheet.getByRole("button", { name: copy.upload.submit });
    expect(add.closest("[data-sheet-body]")).toBeNull();
    expect(add).toHaveAttribute("form", dialog().querySelector("form")!.id);
    expect(add).toBeDisabled();
  });

  it("is in a sheet that passes the accessibility check", async () => {
    const { user, container } = openApp();
    await openSheet(user);
    await choose(user, ["a.jpg"]);
    expect(await axe(container)).toHaveNoViolations();
  });
});
