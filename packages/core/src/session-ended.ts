// The database looks, before every request with a member's pass, whether that session is still open
// (supabase/migrations/20270102120000_open_sessions_only.sql). This is its answer when it is not.
export const SESSION_ENDED_CODE = "PT401";

/** Whether the database refused because the member has been signed out. Any other failure says nothing about the session. */
export const saysSessionEnded = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === SESSION_ENDED_CODE;
