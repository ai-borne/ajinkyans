export const FINISH_SIGN_OUT_PATH = "/api/v1/auth/sign-out";

type Ask = (path: string, init: RequestInit) => Promise<Response>;

/** Asks the server to finish a sign-out that it could not finish before. True only when the server says that it is done. */
export async function askToFinishSignOut(ask: Ask = (path, init) => fetch(path, init)): Promise<boolean> {
  try {
    const answer = await ask(FINISH_SIGN_OUT_PATH, { method: "POST" });
    return answer.ok && ((await answer.json()) as { finished?: unknown } | null)?.finished === true;
  } catch {
    return false;
  }
}
