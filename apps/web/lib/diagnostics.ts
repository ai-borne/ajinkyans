import type { DiagnosticArea, DiagnosticStep } from "@ajinkyans/core/diagnostics";
import { browserDiagnostics } from "./diagnostics-web";

/** Something that broke. `error` is what was thrown, if anything was: only the browser's own words in it are ever sent. */
export type DiagnosticReport = { area: DiagnosticArea; error?: unknown; step?: DiagnosticStep; status?: number; code?: string; route?: string; count?: number };

/**
 * Telling the makers of the app that something broke. The website's version is in lib/diagnostics-web.ts, and an Android or iPhone app
 * adds its own, on Sentry's kit for phones, behind the same shape. Every version has to pass screen-test/diagnostics-contract.ts. What a
 * report may say is in packages/core/src/diagnostics.ts, for all of them. The server's side is lib/diagnostics-server.ts.
 */
export type Diagnostics = {
  /** Never throws and never waits. */
  report: (report: DiagnosticReport) => void;
  /** Notes what the member has just done, for the trail that leads up to a report. Sent only with one. */
  crumb: (step: DiagnosticStep) => void;
  /** Which version of the app this is. */
  setRelease: (release: string) => void;
  /** From now on also reports what breaks with nobody catching it. */
  watch: () => void;
};

/** The diagnostics of the device this runs on. The one line an app changes. */
export const deviceDiagnostics: () => Diagnostics = browserDiagnostics;
