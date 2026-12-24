/**
 * What the device says of its connection. The web version is here; an app would answer from the phone's own network service
 * behind the same `connection()` shape. It is only ever used to do less: nothing the member asks for is refused because of it.
 */
export type Connection = { offline: boolean; savesData: boolean; slow: boolean };

/** What is read of the browser. Safari has no `connection`, so there only being offline can be known. */
export type ConnectionNavigator = { onLine: boolean; connection?: { saveData?: boolean; effectiveType?: string } };

// The browser's own names for lines where one more request holds back the pictures already on their way. "3g" is not one: the
// browser goes by the time a round trip takes, so it says that of good Wi-Fi too when the server is far away.
const SLOW: readonly string[] = ["slow-2g", "2g"];

const browserNavigator = (): ConnectionNavigator | null => (typeof navigator === "undefined" ? null : navigator);

/** With no browser, as on the server, it counts as offline. */
export function connection(nav: ConnectionNavigator | null = browserNavigator()): Connection {
  return {
    offline: !nav?.onLine,
    savesData: nav?.connection?.saveData === true,
    slow: SLOW.includes(nav?.connection?.effectiveType ?? ""),
  };
}

/** Whether to load something before it is asked for. */
export const mayFetchAhead = ({ offline, savesData, slow }: Connection): boolean => !offline && !savesData && !slow;
