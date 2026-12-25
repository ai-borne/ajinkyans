import type { DeviceConnection } from "./connection";

/** What is read of the browser. Safari has no `connection`, so there only being offline can be known. */
export type ConnectionNavigator = { onLine: boolean; connection?: { saveData?: boolean; effectiveType?: string } };
type ConnectionEvents = Pick<EventTarget, "addEventListener" | "removeEventListener">;

// The browser's own names for lines where one more request holds back the pictures already on their way. "3g" is not one: the
// browser goes by the time a round trip takes, so it says that of good Wi-Fi too when the server is far away.
const SLOW: readonly string[] = ["slow-2g", "2g"];
const CHANGES = ["offline", "online"] as const;

/** With no browser, as on the server, it counts as offline. */
export function webConnection(nav: ConnectionNavigator | null, page: ConnectionEvents | null): DeviceConnection {
  return {
    now: () => ({
      offline: !nav?.onLine,
      savesData: nav?.connection?.saveData === true,
      slow: SLOW.includes(nav?.connection?.effectiveType ?? ""),
    }),
    watch: (changed) => {
      const tell = () => changed();
      for (const change of CHANGES) page?.addEventListener(change, tell);
      return () => {
        for (const change of CHANGES) page?.removeEventListener(change, tell);
      };
    },
  };
}

export const browserConnection = (): DeviceConnection =>
  webConnection(typeof navigator === "undefined" ? null : navigator, typeof window === "undefined" ? null : window);
