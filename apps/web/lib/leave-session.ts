import { clearDeviceOnSignOut } from "./clear-device";
import { leaveGuard } from "./leave-guard";

const HOME = "/";

type World = { clear: () => Promise<void>; letGo: () => void; open: (path: string) => void };
const thisPage: World = { clear: clearDeviceOnSignOut, letGo: leaveGuard.letGo, open: (path) => window.location.replace(path) };

/**
 * The session has ended without this page being asked: in another tab, on another device or by itself. What is kept on the device goes, and
 * then the page, by a full load that takes the place of this one, so nothing of the member's stays on the screen or in memory. Something
 * unsaved does not hold it: whoever is asked may be the next person.
 */
export async function leaveSession({ clear, letGo, open }: World = thisPage): Promise<void> {
  await clear().catch(() => undefined);
  letGo();
  open(HOME);
}
