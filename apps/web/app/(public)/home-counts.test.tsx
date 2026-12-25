import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";

// Integration: the real landing page, the real server reader with its short memory, the real parse and the real counts
// line. Only Supabase's client is made up, so the test sees which key the reader uses and what it asks.
const environment = {
  SUPABASE_URL: "https://project.supabase.test",
  SUPABASE_ANON_KEY: "public-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-secret",
  TURNSTILE_SITE_KEY: "site-key",
};
let env: Record<string, string> = environment;
let signedIn: Promise<null>;
const counts = vi.fn();
const flag = vi.fn();
const rpc = vi.fn((name: string) => (name === "public_counts" ? counts() : flag()));
const asked = () => rpc.mock.calls.map(([name]) => name).sort();
const BOTH = ["public_counts", "vouching_enabled"];
const createClient = vi.fn((_url: string, _key: string, _options: unknown) => ({ rpc }));

vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@/lib/viewer", () => ({ getSignedIn: () => signedIn }));
vi.mock("@/lib/env", () => ({ workerEnv: () => env, afterResponse: () => undefined, configured: (value: Record<string, string>) => Boolean(value.SUPABASE_URL && value.SUPABASE_ANON_KEY) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/browser-client", () => ({ browserClient: () => ({ auth: { signInWithOAuth: vi.fn() } }) }));

// A fresh page module, and with it a fresh reader whose memory is empty.
async function open() {
  const { default: HomePage } = await import("./page");
  return render(await HomePage());
}

beforeEach(() => {
  vi.resetModules();
  env = environment;
  signedIn = Promise.resolve(null);
  counts.mockReset();
  flag.mockReset().mockResolvedValue({ data: true, error: null });
  rpc.mockClear();
  createClient.mockClear();
});

describe("landing page counts", () => {
  it("shows the two figures public_counts() returned, read with the anonymous key", async () => {
    counts.mockResolvedValue({ data: [{ alumni: 142, batches: 23 }], error: null });
    await open();
    expect(screen.getByText(copy.home.counts(142, 23))).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("public_counts");
    expect(createClient).toHaveBeenCalledWith(environment.SUPABASE_URL, environment.SUPABASE_ANON_KEY, expect.anything());
    expect(createClient.mock.calls.flat()).not.toContain(environment.SUPABASE_SERVICE_ROLE_KEY);
  });

  it("asks its two questions together, once each, without waiting to learn who is looking", async () => {
    const waiting: (() => void)[] = [];
    const hold = (data: unknown) => () => new Promise((resolve) => waiting.push(() => resolve({ data, error: null })));
    counts.mockImplementation(hold([{ alumni: 700, batches: 30 }]));
    flag.mockImplementation(hold(false));
    let tell: (value: null) => void = () => undefined;
    signedIn = new Promise((resolve) => (tell = resolve));
    const page = open();
    // Neither has been answered, and nobody has said who is looking, yet both are on their way.
    await vi.waitFor(() => expect(asked()).toEqual(BOTH));
    for (const release of waiting) release();
    tell(null);
    await page;
    expect(asked()).toEqual(BOTH);
    expect(screen.getByText(copy.home.counts(700, 30))).toBeInTheDocument();
    for (const line of copy.home.lines) expect(screen.getByText(line)).toBeInTheDocument();
  });

  it("asks again for the next visitor when the last answer was a failure", async () => {
    counts.mockResolvedValueOnce({ data: null, error: { message: "down" } }).mockResolvedValue({ data: [{ alumni: 700, batches: 30 }], error: null });
    const { default: HomePage } = await import("./page");
    render(await HomePage()).unmount();
    render(await HomePage());
    expect(screen.getByText(copy.home.counts(700, 30))).toBeInTheDocument();
  });

  it("asks the database once for many visitors inside the memory window", async () => {
    counts.mockResolvedValue({ data: [{ alumni: 700, batches: 30 }], error: null });
    const { default: HomePage } = await import("./page");
    render(await HomePage());
    render(await HomePage());
    expect(asked()).toEqual(BOTH);
  });

  it("shows no counts line while 99 or fewer have joined, and the exact figures at 100", async () => {
    for (const [alumni, batches, line] of [[0, 0, null], [99, 23, null], [100, 23, "100 alumni from 23 batches have joined."]] as const) {
      vi.resetModules();
      counts.mockResolvedValue({ data: [{ alumni, batches }], error: null });
      const { container, unmount } = await open();
      expect(container.querySelector("[data-landing-counts]")?.textContent ?? null).toBe(line);
      if (!line) expect(container.textContent).not.toMatch(/\d/);
      unmount();
    }
  });

  it("shows no counts line, and still the page, when the database fails or answers oddly", async () => {
    for (const answer of [{ data: null, error: { message: "down" } }, { data: [{ alumni: -4, batches: 1 }], error: null }, { data: [{ alumni: "12", batches: 2 }], error: null }]) {
      vi.resetModules();
      counts.mockResolvedValue(answer);
      const { container, unmount } = await open();
      expect(container.querySelector("[data-landing-counts]")).toBeNull();
      expect(screen.getByRole("heading", { level: 1, name: copy.home.title })).toBeInTheDocument();
      unmount();
    }
  });

  it("does not ask at all, and shows no counts line, without the Supabase keys", async () => {
    env = { TURNSTILE_SITE_KEY: "site-key" };
    const { container } = await open();
    expect(createClient).not.toHaveBeenCalled();
    expect(container.querySelector("[data-landing-counts]")).toBeNull();
  });
});
