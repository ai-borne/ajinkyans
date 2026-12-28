// The database looks, before every request with a member's pass, whether that session is still open
// (supabase/migrations/20270102120000_open_sessions_only.sql). This is its answer when it is not.
export const SESSION_ENDED_CODE = "PT401";

/** Its answer to a member who has read too many pages in an hour (supabase/migrations/20270102140000_reading_pace.sql). */
export const SLOW_DOWN_CODE = "PT429";

const codeOf = (error: unknown): unknown => (typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined);

/** Whether the database refused because the member has been signed out. Any other failure says nothing about the session. */
export const saysSessionEnded = (error: unknown): boolean => codeOf(error) === SESSION_ENDED_CODE;
export const saysSlowDown = (error: unknown): boolean => codeOf(error) === SLOW_DOWN_CODE;
