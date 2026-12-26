import { LOCAL_RELEASE } from "@ajinkyans/core/diagnostics";

declare const __APP_RELEASE__: string | undefined;

/** Which version of the app this is: the commit a deploy built (vite.site.ts), or "local". For the server only: app/layout.tsx puts it on the page. */
export const APP_RELEASE: string = (typeof __APP_RELEASE__ === "string" && __APP_RELEASE__) || LOCAL_RELEASE;
