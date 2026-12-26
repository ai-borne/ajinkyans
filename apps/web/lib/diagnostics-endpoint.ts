import { DIAGNOSTIC_LIMITS } from "@ajinkyans/core/diagnostics";
import { hasRoom, type Limiter } from "./diagnostics-limit";
import { readEnvelope, type Relay } from "./diagnostics-relay";
import { limitedBody, saysTooLarge } from "./limited-body";

// Takes a browser's error report and passes it on. Anybody can send one, since the sign-in page can break too, so everything here is
// about turning away what is not one. It answers with a number and no words, and never says what became of a report.

type World = {
  relay: Relay | null;
  perAddress: Limiter | undefined;
  inAll: Limiter | undefined;
  /** Who is asking: their address, hashed. Only Cloudflare's counter sees it. */
  visitor: () => Promise<string | null>;
  keepGoing: (work: Promise<unknown>) => void;
};

const EVERYBODY = "browser";
const OUR_PAGES = "same-origin";
const answer = (status: number) => new Response(null, { status });

export async function receiveReport(request: Request, { relay, perAddress, inAll, visitor, keepGoing }: World): Promise<Response> {
  if (!relay) return answer(204);
  // A browser too old to say where a request comes from is let through.
  if ((request.headers.get("sec-fetch-site") ?? OUR_PAGES) !== OUR_PAGES) return answer(403);
  if (saysTooLarge(request, DIAGNOSTIC_LIMITS.bytes)) return answer(413);
  if (!(await hasRoom(perAddress, await visitor()))) return answer(429);
  if (!request.body) return answer(400);
  const body = await new Response(limitedBody(request.body, DIAGNOSTIC_LIMITS.bytes)).text().catch(() => null);
  if (body === null) return answer(413);
  const event = readEnvelope(body);
  if (!event) return answer(400);
  // Counted last, so that junk does not take up the room of real reports.
  if (!(await hasRoom(inAll, EVERYBODY))) return answer(429);
  keepGoing(relay.send({ ...event, tags: { ...event.tags, side: "browser" } }));
  return answer(204);
}
