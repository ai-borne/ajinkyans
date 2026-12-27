import { MEMBER_PATHS } from "./member-nav";

/** How a visit to Google or Apple that began in Settings, Account ended. It is all the address that leads back there says. */
export const ACCOUNT_RETURNS = ["connected", "taken", "notConnected", "appleOff", "appleOther", "appleNotOff", "appleStopped"] as const;
export type AccountReturn = (typeof ACCOUNT_RETURNS)[number];

const PARAM = "back";
export const ACCOUNT_PATH = `${MEMBER_PATHS.settings}/account`;

export const accountReturnPath = (how?: AccountReturn): string => (how ? `${ACCOUNT_PATH}?${PARAM}=${how}` : ACCOUNT_PATH);

/** Anything but one of the words above is nothing, whoever wrote the address. */
export function accountReturn(query: Readonly<Record<string, unknown>>): AccountReturn | null {
  return ACCOUNT_RETURNS.find((how) => how === query[PARAM]) ?? null;
}
