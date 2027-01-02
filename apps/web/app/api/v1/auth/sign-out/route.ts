import { signOutAnswer } from "@ajinkyans/core/sign-out";
import { endSession } from "@/lib/end-session";
import { bearerToken } from "@/lib/request-source";
import { json } from "@/lib/responses";
import { finishSignOut } from "@/lib/unfinished-sign-out";

// With a sign-in in the header, as a phone app sends it: signs that member out everywhere. Without one: tries again to finish the
// sign-outs that could not be finished before, from what this server sealed for itself in a cookie. That needs nobody to be signed in,
// and touches nobody who is. The answer says only whether anything is left to do, and how it ended (packages/core/src/sign-out.ts).
export async function POST(request: Request) {
  const token = bearerToken(request);
  if (!token) return json(signOutAnswer(await finishSignOut()));
  return json(signOutAnswer((await endSession("global", token)) ? "finished" : "unfinished"));
}
