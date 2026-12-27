import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { copy } from "@/content/copy";
import { resizePhoto } from "@/lib/photo-resizer";
import type { UploadStore } from "@/lib/upload-store";
import { withProviders } from "./fake-supabase";
import { fakeUnsentDevice } from "./fake-unsent-device";
import { copiesOf, photo, stubUploadEnvironment } from "@/view-models/upload-hook-fixtures";
import { StatusRibbon } from "@/components/status-ribbon";
import { useUploadDoor } from "@/components/upload-door";
import { UploadFab } from "@/components/upload-fab";
import { UploadHost, UploadsOf } from "@/components/upload-host";

// Shared by the tests of the upload in the member layout: the layout with its band, its floating button and the upload over whatever page
// is open, and what a member does with them. The upload is the real one; only the server, the resizer and Cloudflare's widget are made
// up. It makes those up itself, so a test file imports it before any component.
const MEMBER = "11111111-1111-4111-8111-111111111111";
export const OWN_BATCH = 1985;

// The address, which a test changes as the member would.
const address = vi.hoisted(() => {
  const watchers = new Set<() => void>();
  const watch = (changed: () => void) => {
    watchers.add(changed);
    return () => void watchers.delete(changed);
  };
  return { at: "/archive", watch, watchers, push: vi.fn() };
});
export { address };
export function goTo(path: string) {
  address.at = path;
  for (const changed of address.watchers) changed();
}
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return { usePathname: () => useSyncExternalStore(address.watch, () => address.at), useRouter: () => ({ refresh: vi.fn(), push: address.push }) };
});
export const told = { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("sonner", () => ({
  toast: {
    success: (words: string, more: object) => {
      told.success(words, more);
      return "the message";
    },
    error: (words: string, ...more: object[]) => told.error(words, ...more),
    dismiss: (id: string) => told.dismiss(id),
    // The message at the end, for as long as nothing has let it go.
    getToasts: () => (told.dismiss.mock.calls.length > 0 ? [] : told.success.mock.calls.map(([, more]) => ({ id: "the message", ...(more as object) }))),
  },
}));
vi.mock("@/components/providers", () => ({ useSupabase: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock("@/lib/photo-resizer", () => ({ resizePhoto: vi.fn() }));
vi.mock("@/lib/capture-day", () => ({ captureDayOf: async () => null, fetchDateReader: vi.fn() }));
let store: UploadStore;
vi.mock("@/lib/upload-store", async (original) => ({ ...(await original<object>()), uploadStore: () => store }));
export const widgets: Record<string, unknown>[] = [];
export const TICK = "I am a person";
vi.mock("@/components/turnstile-field", async () => {
  return {
    // Cloudflare's box, which the member ticks.
    TurnstileField: (props: { onToken: (token: string) => void }) => {
      widgets.push(props);
      return (
        <button type="button" data-check="" onClick={() => props.onToken("token")}>
          {TICK}
        </button>
      );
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
      <UploadsOf memberId={MEMBER} passoutYear={OWN_BATCH} />
      <StatusRibbon />
      <main key={at}>{at.endsWith("?add") ? <Asking /> : at}</main>
      <Added />
      <UploadFab />
    </UploadHost>
  );
}

/** What a test looks at and changes of the made-up server. */
export const world = {} as { env: ReturnType<typeof stubUploadEnvironment>; failNames: string[]; device: ReturnType<typeof fakeUnsentDevice> };
beforeEach(() => {
  window.history.replaceState(null, "");
  address.at = "/archive";
  address.push.mockImplementation(goTo);
  window.localStorage.clear();
  world.failNames = [];
  widgets.length = 0;
  world.device = fakeUnsentDevice();
  store = world.device.open();
  world.env = stubUploadEnvironment(() => world.failNames);
  vi.mocked(resizePhoto).mockImplementation(async (file) => copiesOf(file));
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

export type User = ReturnType<typeof userEvent.setup>;
export const openApp = () => ({ user: userEvent.setup(), ...render(<App />, { wrapper: withProviders(null).Providers }) });
/** The app is closed, as when it is swiped away, and opened again on the same device. */
export function reopenApp(app: ReturnType<typeof openApp>) {
  app.unmount();
  world.device.close(store);
  store = world.device.open();
  return openApp();
}
export const theSheet = () => screen.queryByRole("dialog", { name: copy.upload.title });
export const dialog = () => screen.getByRole("dialog", { name: copy.upload.title });
/** The browser's chooser, while it is open. */
export const chooser = () => document.querySelector<HTMLInputElement>('input[type="file"]');
export const pressAdd = (user: User) => user.click(screen.getByRole("link", { name: copy.profile.addPhotograph }));
/** The member picks these in the chooser that is open. */
export const pick = async (user: User, names: string[]) => user.upload(chooser()!, names.map((name) => photo(name)));
/** The + and then the photographs, as a member adds them. */
export const add = async (user: User, names: string[]) => {
  await pressAdd(user);
  await pick(user, names);
  return within(await screen.findByRole("dialog", { name: copy.upload.title }));
};
export const post = async (user: User, count: number) => {
  await user.click(within(dialog()).getByRole("button", { name: copy.upload.submit(count) }));
  await waitFor(() => expect(theSheet()).not.toBeInTheDocument());
};
export const closeSheet = async (user: User) => {
  await user.keyboard("{Escape}");
  await waitFor(() => expect(theSheet()).not.toBeInTheDocument());
};
export const band = () => screen.getAllByRole("status")[0]!;
export const batchLine = (year: number) => copy.upload.batchLine(String(year));
