// The answer every small write to the database gives the screen: done, or failed. Shared by likes and blocks.
export type WriteResult = { ok: true } | { ok: false; reason: "failed" };

// Runs one supabase-js write and turns a refusal, or a call that throws, into the same typed failure.
export async function settleWrite(call: () => PromiseLike<{ error: unknown }>): Promise<WriteResult> {
  try {
    const { error } = await call();
    return error ? { ok: false, reason: "failed" } : { ok: true };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
