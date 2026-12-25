import { browserConnection } from "./connection-web";

/** What the device says of its line. Nothing the member asks for is refused because of it: it is done less, later or one at a time. */
export type Connection = { offline: boolean; savesData: boolean; slow: boolean };

/**
 * The device's connection. The website's version is in lib/connection-web.ts, and an Android or iPhone app adds its own, on the phone's
 * network service, behind the same shape. Every version has to pass screen-test/connection-contract.ts.
 */
export type DeviceConnection = {
  now: () => Connection;
  /** Calls when the device goes offline and when it comes back. Gives back the way to stop. */
  watch: (changed: () => void) => () => void;
};

/** The connection of the device this runs on. The one line an app changes. */
export const deviceConnection = (): DeviceConnection => browserConnection();

export const connection = (): Connection => deviceConnection().now();

/** Whether to load something before it is asked for. */
export const mayFetchAhead = ({ offline, savesData, slow }: Connection): boolean => !offline && !savesData && !slow;
