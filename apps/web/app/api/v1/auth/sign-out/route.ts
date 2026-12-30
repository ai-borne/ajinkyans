import { json } from "@/lib/responses";
import { finishSignOut } from "@/lib/unfinished-sign-out";

// Tries again to finish a sign-out that the sign-in service could not be told of. Nobody is signed in here any more, so there is no
// session to ask for: it works from what this server sealed for itself, and does nothing without it.
export async function POST() {
  return json({ finished: await finishSignOut() });
}
