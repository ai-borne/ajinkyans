import { describe, expect, it, vi } from "vitest";
import { askSignInLink } from "./sign-in-links";
import type { CoreClient } from "./queries";

const client = (rpc: () => Promise<unknown>) => ({ rpc: vi.fn(rpc) }) as unknown as Pick<CoreClient, "rpc">;

describe("asking to connect a sign-in", () => {
  it("names the one sign-in, and leaves who is asking to the member's own session", async () => {
    const asked = client(async () => ({ data: null, error: null }));
    expect(await askSignInLink(asked, "apple")).toEqual({ ok: true });
    expect(asked.rpc).toHaveBeenCalledWith("ask_sign_in_link", { p_provider: "apple" });
  });

  it("is never taken for done when the database refuses or does not answer", async () => {
    expect(await askSignInLink(client(async () => ({ error: { code: "42501", message: "words" } })), "apple")).toEqual({ ok: false, code: "42501" });
    expect(await askSignInLink(client(() => Promise.reject(new Error("offline"))), "google")).toEqual({ ok: false });
  });
});
