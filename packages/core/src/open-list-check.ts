import { KEPT_PHOTOS_QUESTION, LIST_QUESTIONS } from "./constants";
import { askGonePhotos } from "./kept-photos";

// A list of photographs that stays open while the member is somewhere else. When they come back the app asks the server which of the
// photographs it has loaded they may not see any more, with the same question as for the copies a phone keeps (kept-photos.ts), so that the
// list can start again without them. When to ask, about which, and how often, for the website and a later Android or iPhone app.

type Ask = Parameters<typeof askGonePhotos>[0];
export type OpenList = {
  /** What the member has in sight. */
  onScreen: readonly string[];
  /** Everything the list has loaded, in its order. Those on the screen may be among them. */
  loaded: readonly string[];
};
/** One list: when all of it was last asked about, when the last clear answer came, and what a round that is not through yet has done. */
type Round = { allAt: number; answeredAt: number; done: Set<string> };

const { screenAgainMs, allAgainMs, atOnce, oneBackMs } = LIST_QUESTIONS;
const MOST = KEPT_PHOTOS_QUESTION.ids;

/** One for the whole visit, because every list draws on the same questions. */
export function makeOpenListCheck(now: () => number = Date.now) {
  const lists = new Map<string, Round>();
  let asking = false;
  let [inHand, countedAt] = [atOnce as number, now()];

  /** Whether this list was open before in this visit, so that opening it now is coming back to it. */
  function open(list: string): boolean {
    if (lists.has(list)) return true;
    lists.set(list, { allAt: Number.NEGATIVE_INFINITY, answeredAt: Number.NEGATIVE_INFINITY, done: new Set() });
    return false;
  }

  /** How many questions there are now. */
  function count(): number {
    const at = now();
    inHand = Math.min(atOnce, inHand + (at - countedAt) / oneBackMs);
    countedAt = at;
    return inHand;
  }

  /** All of it, those on the screen first; or one question about these alone while the last round is fresh. */
  function toAsk({ allAt, done }: Round, { onScreen, loaded }: OpenList): { ids: string[]; all: boolean } {
    if (now() - allAt < allAgainMs) return { ids: onScreen.slice(0, MOST), all: false };
    return { ids: [...new Set([...onScreen, ...loaded.filter((id) => !done.has(id))])], all: true };
  }

  /**
   * The member comes back to this list. `gone` is called with each answer that names some. An answer that is not clear ends it, changes
   * nothing and costs nothing: what is left is asked about at the next return.
   */
  async function comesBack(list: string, photos: OpenList, ask: Ask, gone: (photoIds: string[]) => void): Promise<void> {
    open(list);
    const round = lists.get(list)!;
    if (asking || now() - round.answeredAt < screenAgainMs) return;
    asking = true;
    // With every question back in hand there is no need to go on with an old round.
    if (count() === atOnce) round.done.clear();
    try {
      const { ids, all } = toAsk(round, photos);
      if (ids.length === 0) return;
      for (let from = 0; from < ids.length; from += MOST) {
        const question = ids.slice(from, from + MOST);
        const answer = count() >= 1 ? await askGonePhotos(ask, question) : null;
        if (!answer) return;
        inHand -= 1;
        round.answeredAt = now();
        if (all) question.forEach((id) => round.done.add(id));
        if (answer.length > 0) gone(answer);
      }
      if (!all) return;
      round.allAt = now();
      round.done.clear();
    } finally {
      asking = false;
    }
  }

  return { open, comesBack };
}
export type OpenListCheck = ReturnType<typeof makeOpenListCheck>;
