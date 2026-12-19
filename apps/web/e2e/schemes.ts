// The two settings a phone can have. Shared by the browser tests, so the list lives here once.
export const SCHEMES = ["light", "dark"] as const;
export type Scheme = (typeof SCHEMES)[number];
