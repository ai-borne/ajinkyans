import { saysSessionEnded } from "@ajinkyans/core/client";
import { SESSION_ENDED } from "./member-fetch";
import { leaveSession } from "./leave-session";

type Ask = typeof fetch;

/** The database's answers to a member's screen, handed on as they are. One that says the session has ended ends the visit. */
export const noticingSessionEnd =
  (ask: Ask = (...request) => fetch(...request), sessionEnded: () => void = () => void leaveSession()): Ask =>
  async (...request) => {
    const answer = await ask(...request);
    if (answer.status === SESSION_ENDED && saysSessionEnded(await answer.clone().json().catch(() => null))) sessionEnded();
    return answer;
  };
