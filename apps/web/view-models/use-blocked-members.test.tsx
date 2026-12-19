import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { fakeSupabase, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { useBlockedMembers } from "./use-blocked-members";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const meera = "22222222-2222-4222-8222-222222222222";
const vikram = "33333333-3333-4333-8333-333333333333";
const blocks = { data: [{ blocked_id: meera, created_at: "2026-12-19T10:00:00Z" }, { blocked_id: vikram, created_at: "2026-12-18T10:00:00Z" }] };

function ready(answers: { blocks?: FakeAnswer | (() => FakeAnswer); names?: FakeAnswer } = {}) {
  const database = fakeSupabase({
    member_blocks: answers.blocks ?? blocks,
    profiles: answers.names ?? { data: [{ id: meera, username: "Meera" }] },
  });
  const { Providers, queries } = withProviders(database.client);
  const invalidate = vi.spyOn(queries, "invalidateQueries");
  const hook = renderHook(() => useBlockedMembers(), { wrapper: Providers });
  return { database, invalidate, ...hook };
}

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.success).mockClear();
});

describe("useBlockedMembers", () => {
  it("lists the member's own blocks, newest first, each named, or with the content file's stand-in", async () => {
    const { database, result } = ready();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.members).toEqual([
      { id: meera, name: "Meera" },
      { id: vikram, name: copy.block.unnamed },
    ]);
    expect(database.asked).toContainEqual(["profiles", "in", "id", [meera, vikram]]);
    expect(JSON.stringify(database.asked)).not.toMatch(/school_number/);
  });

  it("says the list could not be read", async () => {
    const { result } = ready({ blocks: { error: { message: "denied" } } });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.members).toEqual([]);
  });

  it("unblocks by id only, says so by name, and reads the list and the photographs again", async () => {
    let answer: FakeAnswer = blocks;
    const { database, invalidate, result } = ready({ blocks: () => answer });
    await waitFor(() => expect(result.current.members).toHaveLength(2));
    answer = {};
    await act(() => result.current.unblock(meera));
    expect(database.asked).toContainEqual(["member_blocks", "delete"]);
    expect(database.asked).toContainEqual(["member_blocks", "eq", "blocked_id", meera]);
    expect(toast.success).toHaveBeenCalledWith(copy.block.unblocked("Meera"));
    expect(invalidate).toHaveBeenCalled();
    expect(result.current.busyId).toBeNull();
  });

  it("says, from the content file, that a refused unblock did not happen", async () => {
    let answer: FakeAnswer = blocks;
    const { result } = ready({ blocks: () => answer });
    await waitFor(() => expect(result.current.members).toHaveLength(2));
    answer = { error: { message: "denied" } };
    await act(() => result.current.unblock(vikram));
    expect(toast.error).toHaveBeenCalledWith(copy.block.unblockFailed);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("asks nothing without a session", () => {
    const { Providers } = withProviders(null);
    const { result } = renderHook(() => useBlockedMembers(), { wrapper: Providers });
    expect(result.current.members).toEqual([]);
  });
});
