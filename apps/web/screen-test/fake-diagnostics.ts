import type { Diagnostics, DiagnosticReport } from "@/lib/diagnostics";

/** Keeps what it is told and sends nothing. Every screen test has it (screen-test/setup.ts), so none can reach Sentry. */
export function fakeDiagnostics() {
  const reports: DiagnosticReport[] = [];
  const crumbs: string[] = [];
  let release = "";
  let watching = false;
  const diagnostics: Diagnostics = {
    report: (report) => void reports.push(report),
    crumb: (step) => void crumbs.push(step),
    setRelease: (name) => void (release = name),
    watch: () => void (watching = true),
  };
  const forget = () => void (reports.splice(0), crumbs.splice(0));
  return { diagnostics, reports, crumbs, release: () => release, watching: () => watching, forget };
}

/** The one that screen-test/setup.ts puts in place of the browser's, so that a test can read what a screen reported. */
export const told = fakeDiagnostics();
