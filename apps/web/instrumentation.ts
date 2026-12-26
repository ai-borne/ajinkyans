import { reportThrown } from "@/lib/diagnostics-server";

/** The framework calls this with whatever a page or a route threw. The request it passes too holds cookies and addresses, and is not used. */
export const onRequestError = (error: unknown, _request: unknown, context: { routePath: string; routeType: string }): void => reportThrown(error, context);
