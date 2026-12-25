/**
 * When the top bar is out of the way: it goes as the member scrolls down and comes back as soon as they scroll up. Only the rule is
 * here, so an app's own list can follow the same one. `turn` is where the page last changed direction.
 */
export type Bar = { away: boolean; last: number; turn: number };

// How far a finger goes before it means it. Less than this is a tremble.
const MEANT = 8;

/** The bar in sight, with the page wherever it is now. */
export const barAt = (top: number): Bar => ({ away: false, last: top, turn: top });

/** The bar after the page has moved to `top`. `room` is how far down the page can go, and `height` is the bar's own. */
export function barAfter(bar: Bar, { top, room }: { top: number; room: number }, height: number): Bar {
  // An iPhone lets the page go past its ends and springs back. That is not the member turning round.
  const at = Math.min(Math.max(top, 0), Math.max(room, 0));
  // So near the top, the room the bar takes in the page would be left empty.
  if (at <= height) return barAt(at);
  // Still at the very end, but higher up: the page got shorter, and the member did not move.
  if (at >= room && at < bar.last) return { ...bar, last: at, turn: at };
  const turned = (at - bar.last) * (bar.last - bar.turn) < 0;
  const turn = turned ? bar.last : bar.turn;
  const moved = at - turn;
  return { away: Math.abs(moved) < MEANT ? bar.away : moved > 0, last: at, turn };
}
