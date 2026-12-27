// When the timed jobs run, by the world's clock (UTC), and the name Sentry watches the hourly one under.

/** Erasing the files of removed photographs: once a day, at 2:47 in the night in India. */
export const ERASURE_SCHEDULE = "17 21 * * *";
/** Copying new photographs to the vault: every hour. */
export const VAULT_JOB = { name: "ajinkyans-photo-copies", schedule: "23 * * * *" } as const;
