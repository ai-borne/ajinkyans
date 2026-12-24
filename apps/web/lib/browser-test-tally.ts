// CI splits the browser tests over several machines (.github/workflows/ci.yml). This compares what the machines ran with
// the unsplit list, test by test, so that a split can never lose a test unseen. It reads Playwright's own JSON reports.

/** The name is the browser, place and full title. Playwright refuses two tests with one title in a file, so it is unique. */
export type BrowserTest = { name: string; status: string };

type Spec = { title: string; file: string; line: number; tests: Array<{ projectName: string; status: string }> };
type Suite = { title: string; specs?: Spec[]; suites?: Suite[] };
type Report = { suites: Suite[]; errors?: Array<{ message?: string }> };

/** The file that holds the unsplit list, beside the machines' own reports. */
export const LISTED_REPORT = "listed.json";

// Playwright's word for a test that did what it should at the first try. A retry that passed is "flaky".
const PASSED = "expected";

function asReport(data: unknown): Report {
  if (typeof data === "object" && data !== null && Array.isArray((data as Report).suites)) return data as Report;
  throw new Error("This is not a Playwright report.");
}

// "groups" holds the describe titles around the suite's tests. The outermost suite is the file, which has its own place.
function testsInSuite(suite: Suite, groups: string[] = []): BrowserTest[] {
  const own = (suite.specs ?? []).flatMap((spec) => {
    if (!Array.isArray(spec.tests)) throw new Error("This is not a Playwright report: a test has no result.");
    const title = [`${spec.file}:${spec.line}`, ...groups, spec.title].join(" › ");
    return spec.tests.map(({ projectName, status }) => ({ name: `[${projectName}] ${title}`, status }));
  });
  return [...own, ...(suite.suites ?? []).flatMap((inner) => testsInSuite(inner, [...groups, inner.title]))];
}

export function testsIn(report: unknown): BrowserTest[] {
  return asReport(report).suites.flatMap((file) => testsInSuite(file));
}

/** What is wrong with a split run, one line each, or nothing if every test in the unsplit list passed exactly once. */
export function tallyProblems(unsplit: unknown, machines: unknown[]): string[] {
  const listed = testsIn(unsplit);
  const ran = machines.flatMap(testsIn);
  const listedNames = new Set(listed.map(({ name }) => name));
  const ranNames = new Set<string>();

  const problems = [unsplit, ...machines]
    .flatMap((report) => asReport(report).errors ?? [])
    .map(({ message }) => `Playwright reported an error: ${message}`);
  if (listed.length === 0) problems.push("The unsplit list is empty, so it proves nothing.");
  if (ran.length !== listed.length) problems.push(`The unsplit list has ${listed.length} tests, and the machines ran ${ran.length}.`);
  for (const { name, status } of ran) {
    if (ranNames.has(name)) problems.push(`Ran more than once: ${name}`);
    if (!listedNames.has(name)) problems.push(`Ran, but is not on the list: ${name}`);
    if (status !== PASSED) problems.push(`Did not simply pass (${status}): ${name}`);
    ranNames.add(name);
  }
  for (const { name } of listed) if (!ranNames.has(name)) problems.push(`Is on the list, but never ran: ${name}`);
  return problems;
}
