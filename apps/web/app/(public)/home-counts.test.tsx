import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";

// Integration: the real landing page, the real server reader with its short memory, the real parse and the real counts
// line. Only Supabase's client is made up, so the test sees which key the reader uses and what it asks.
const signedOut = { userId: null, email: null, profile: null, vouchingEnabled: true, suggestedName: null };
const environment = {
  SUPABASE_URL: "https://project.supabase.test",
  SUPABASE_ANON_KEY: "public-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-secret",
  TURNSTILE_SITE_KEY: "site-key",
};
let env: Record<string, string> = environment;
const rpc = vi.fn();
const createClient = vi.fn((_url: string, _key: string, _options: unknown) => ({ rpc }));

vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@/lib/viewer", () => ({ getViewer: async () => signedOut }));
vi.mock("@/lib/env", () => ({ workerEnv: () => env, configured: (value: Record<string, string>) => Boolean(value.SUPABASE_URL && value.SUPABASE_ANON_KEY) }));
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
  rpc.mockReset();
  createClient.mockClear();
});

describe("landing page counts", () => {
  it("shows the two figures public_counts() returned, read with the anonymous key", async () => {
    rpc.mockResolvedValue({ data: [{ alumni: 142, batches: 23 }], error: null });
    await open();
    expect(screen.getByText(copy.home.counts(142, 23))).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("public_counts");
    expect(createClient).toHaveBeenCalledWith(environment.SUPABASE_URL, environment.SUPABASE_ANON_KEY, expect.anything());
    expect(createClient.mock.calls.flat()).not.toContain(environment.SUPABASE_SERVICE_ROLE_KEY);
  });

  it("asks the database once for many visitors inside the short memory window", async () => {
    rpc.mockResolvedValue({ data: [{ alumni: 7, batches: 3 }], error: null });
    const { default: HomePage } = await import("./page");
    render(await HomePage());
    render(await HomePage());
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("shows no counts line when the database says no one has joined", async () => {
    rpc.mockResolvedValue({ data: [{ alumni: 0, batches: 0 }], error: null });
    const { container } = await open();
    expect(container.querySelector("[data-landing-counts]")).toBeNull();
  });

  it("shows no counts line, and still the page, when the database fails or answers oddly", async () => {
    for (const answer of [{ data: null, error: { message: "down" } }, { data: [{ alumni: -4, batches: 1 }], error: null }, { data: [{ alumni: "12", batches: 2 }], error: null }]) {
      vi.resetModules();
      rpc.mockResolvedValue(answer);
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
