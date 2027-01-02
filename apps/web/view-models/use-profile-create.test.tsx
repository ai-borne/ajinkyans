import { act, renderHook } from "@testing-library/react";
import type { FormEvent } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { DiagnosticReport } from "@/lib/diagnostics";
import { fakeSupabase, type FakeAnswer } from "@/screen-test/fake-supabase";
import { useProfileCreate } from "./use-profile-create";

const reported = vi.hoisted(() => [] as DiagnosticReport[]);
const world = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/diagnostics", () => ({ deviceDiagnostics: () => ({ report: (report: DiagnosticReport) => void reported.push(report) }) }));
vi.mock("@/components/providers", () => ({ useSupabase: () => world.client }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

beforeEach(() => {
  reported.length = 0;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
});

async function signUp(suggestedName: string, answer: FakeAnswer = {}) {
  const database = fakeSupabase({ profiles: answer });
  world.client = { ...database.client, auth: { getUser: async () => ({ data: { user: { id: "m1" } }, error: null }) } };
  const form = document.createElement("form");
  for (const [name, value] of Object.entries({ schoolNumber: "1204", passoutYear: "1998" })) {
    form.appendChild(Object.assign(document.createElement("input"), { name, value }));
  }
  const { result } = renderHook(() => useProfileCreate({ suggestedName }));
  await act(() => result.current.onSubmit({ preventDefault: () => undefined, currentTarget: form } as unknown as FormEvent<HTMLFormElement>));
  return { result, sent: database.asked.filter(([, method]) => method === "insert").map(([, , row]) => row) };
}

describe("a newcomer's first form", () => {
  it("saves the name Google gave", async () => {
    const { result, sent } = await signUp("Sunil Pawar");
    expect(sent).toEqual([expect.objectContaining({ username: "Sunil Pawar", school_number: "1204", city: null })]);
    expect([result.current.error, reported]).toEqual([null, []]);
  });

  it("tells the makers when the database will not have the profile, by its code alone", async () => {
    const { result } = await signUp("Sunil Pawar", { error: { code: "23514", message: "Sunil Pawar" } });
    expect(result.current.error).toBe(copy.profile.check);
    expect(reported).toEqual([{ area: "profile", step: "save", code: "23514" }]);
  });

  it("does not when the name is taken: it asks for another", async () => {
    const { result } = await signUp("Sunil Pawar", { error: { code: "23505", message: "username" } });
    expect([result.current.error, result.current.showUsername, reported]).toEqual([copy.profile.nameTaken, true, []]);
  });

  it("nor when it has a word that is kept for admins: it says so, and asks for another", async () => {
    const { result } = await signUp("Support Team", { error: { code: "P4031", message: "this username is kept for admins" } });
    expect([result.current.error, result.current.showUsername, reported]).toEqual([copy.profile.nameReserved, true, []]);
  });
});
