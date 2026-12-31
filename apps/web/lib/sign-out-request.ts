import { FINISH_SIGN_OUT_PATH, SIGN_OUT_OUTCOMES, type SignOutOutcome } from "@ajinkyans/core/sign-out";

type Ask = (path: string, init: RequestInit) => Promise<Response>;

/** Asks the server to finish a sign-out that it could not finish before. Null when there was no clear answer. */
export async function askToFinishSignOut(ask: Ask = (path, init) => fetch(path, init)): Promise<SignOutOutcome | null> {
  try {
    const answer = await ask(FINISH_SIGN_OUT_PATH, { method: "POST" });
    const told = answer.ok ? ((await answer.json()) as { outcome?: unknown } | null)?.outcome : null;
    return SIGN_OUT_OUTCOMES.find((outcome) => outcome === told) ?? null;
  } catch {
    return null;
  }
}
