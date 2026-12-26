import { diagnosticsContract } from "../screen-test/diagnostics-contract.ts";
import { fakeDiagnostics } from "../screen-test/fake-diagnostics.ts";
import { settle } from "../screen-test/fake-line.ts";
import type { DiagnosticReport } from "./diagnostics.ts";
import { webDiagnostics } from "./diagnostics-web.ts";

diagnosticsContract("the browser's", () => {
  const sent: DiagnosticReport[] = [];
  return {
    start: () => webDiagnostics({ page: new EventTarget(), log: { error: () => undefined }, load: async () => ({ send: (report) => void sent.push(report) }), release: "local" }),
    handedOver: async () => (await settle(), sent),
  };
});

diagnosticsContract("the made-up one in the tests", () => {
  const fake = fakeDiagnostics();
  return { start: () => fake.diagnostics, handedOver: async () => fake.reports };
});
