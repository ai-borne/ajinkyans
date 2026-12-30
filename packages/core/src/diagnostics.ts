/**
 * What an error report may say. A report is put together from the short list here and from nothing else, so whatever else an error,
 * a page or a library holds is never looked at. The website, its server and a later app all follow it, and the server applies it
 * again to whatever arrives. A report says what broke and where in the code, and nothing of who it happened to.
 */

/** Not a fault but something unusual that the server noticed, told in a number. Only the server can send one. */
export const DIAGNOSTIC_ALERTS = {
  newAdmin: "NewAdminAlert",
  removals: "ManyRemovalsAlert",
  reading: "FastReadingAlert",
  opening: "ManyPhotographsAlert",
  refusals: "ManyRefusalsAlert",
} as const;
export type DiagnosticAlert = keyof typeof DIAGNOSTIC_ALERTS;
export const isAlert = (area: DiagnosticArea): area is DiagnosticAlert => area in DIAGNOSTIC_ALERTS;

/** What went wrong, and the name the report is filed under. */
export const DIAGNOSTIC_FAILURES = {
  screen: "ScreenError",
  promise: "RejectionError",
  upload: "UploadError",
  signIn: "SignInError",
  signOut: "SignOutError",
  connect: "ConnectError",
  appleOff: "AppleOffError",
  tags: "TagsError",
  profile: "ProfileError",
  report: "ReportError",
  server: "ServerError",
  vault: "PhotoCopiesError",
  erasure: "PhotoErasureError",
  backup: "DatabaseBackupError",
  record: "AdminRecordError",
  watch: "WatchError",
  ...DIAGNOSTIC_ALERTS,
} as const;
export type DiagnosticArea = keyof typeof DIAGNOSTIC_FAILURES;
export const DIAGNOSTIC_AREAS = Object.keys(DIAGNOSTIC_FAILURES) as [DiagnosticArea, ...DiagnosticArea[]];

/** Where in it. Also what a member had just done, for the trail that leads up to a report. Always one of these, never words made up at the time. */
export const DIAGNOSTIC_STEPS = [
  "botCheck", "provider", "request", "exchange", "viewer", "ask", "token", "revoke",
  "uploadStarted", "uploadWaiting", "attempt", "answer", "limit", "heic",
  "tagsSent", "email", "save", "removable", "remove",
  "page", "route", "middleware",
  "list", "copy", "behind", "gone", "erase", "late",
  "keep", "finish",
] as const;
export type DiagnosticStep = (typeof DIAGNOSTIC_STEPS)[number];

export const DIAGNOSTIC_LIMITS = {
  /** The most reports one open page sends. */
  perPage: 5,
  /** The part of them that is sent, from 0 to 1. All, while there are few members: turn it down if the month's allowance runs short. */
  share: 1,
  crumbs: 10,
  errors: 3,
  frames: 40,
  text: 2_000,
  bytes: 65_536,
} as const;

/** Stands for words that were not sent. */
export const WITHHELD = "(words withheld)";
const OTHER_FILE = "other";
const NO_NAME = "?";
const PLAIN_ERROR = "Error";
/** The version of an app that no deploy made. */
export const LOCAL_RELEASE = "local";

export type DiagnosticFrame = { filename?: string; function?: string; lineno?: number; colno?: number; in_app?: boolean };
export type DiagnosticError = { type?: string; value?: string; stacktrace?: { frames?: DiagnosticFrame[] } };
export type DiagnosticTags = { area: DiagnosticArea; side: "browser" | "server"; step?: DiagnosticStep; status?: number; code?: string; route?: string; count?: number };
/** The part of Sentry's own event format that is used. */
export type DiagnosticEvent = {
  event_id: string;
  /** In seconds. */
  timestamp: number;
  platform: "javascript";
  level: "error";
  release: string;
  environment?: string;
  tags: DiagnosticTags;
  fingerprint?: string[];
  exception: { values: DiagnosticError[] };
  breadcrumbs?: { category: DiagnosticStep; timestamp: number }[];
};

// The names in the code of a built page are one to three letters long, and what follows a dot is a property. Neither can hold a digit
// here, so a school number, an id or a token used as a name does not pass.
const PROPERTY = "[a-z][a-zA-Z]{0,29}";
const CHAIN = `(?:[a-zA-Z_$]{1,3}|undefined|null)(?:\\.${PROPERTY}){0,3}`;

// The sentences browsers write themselves. Only the part that matches is sent: what follows can quote what the code was given.
const BROWSER_WORDS = [
  "Failed to fetch dynamically imported module",
  "Importing a module script failed",
  "error loading dynamically imported module",
  "Failed to fetch",
  "Load failed",
  "NetworkError when attempting to fetch resource",
  "The network connection was lost",
  "Maximum call stack size exceeded",
  "Invalid array length",
  "Invalid time value",
  "Invalid URL",
  "Unexpected token",
  "Unexpected end of (?:JSON )?input",
  "JSON Parse error",
  "The (?:operation|request|user) (?:was |has been )?(?:aborted|timed out)",
  "The quota has been exceeded",
  "Cannot use 'in' operator",
  "Converting circular structure to JSON",
  `Can't find variable: ${PROPERTY}`,
  `Cannot (?:read|set) properties of (?:undefined|null)(?: \\((?:reading|setting) '${PROPERTY}'\\))?`,
  `(?:undefined|null) is not (?:an object|a function)(?: \\(evaluating '${CHAIN}'\\))?`,
  `${CHAIN} is not (?:a function|a constructor|iterable|defined)`,
  "Failed to execute '[a-zA-Z]{1,40}' on '[a-zA-Z]{1,40}'",
].map((words) => new RegExp(`^${words}(?![\\w@-])`));
const REACT_WORDS = /^Minified React error #\d{1,4}/;
const BROWSER_ERRORS: readonly string[] = [
  "TypeError", "ReferenceError", "RangeError", "SyntaxError", "URIError", "AbortError", "TimeoutError", "NetworkError",
  "QuotaExceededError", "InvalidStateError", "NotFoundError", "DataCloneError", "SecurityError", "NotAllowedError",
];

/** An error's own words, if it was the browser or React that wrote them. Anybody else's can name a member, so they are withheld. */
export function safeMessage(type: string, message: string | undefined): string {
  const said = message ?? "";
  const react = type === PLAIN_ERROR ? REACT_WORDS.exec(said)?.[0] : undefined;
  if (react) return react;
  if (!BROWSER_ERRORS.includes(type)) return WITHHELD;
  for (const words of BROWSER_WORDS) {
    const kept = words.exec(said)?.[0];
    if (kept) return kept;
  }
  return WITHHELD;
}

const ERROR_NAME = /^(?:[A-Z][A-Za-z]{0,40})?(?:Error|Exception)$/;
export const safeType = (name: string | undefined): string => (name && ERROR_NAME.test(name) ? name : PLAIN_ERROR);

const PAGE_SCRIPT = /^(?:https?:\/\/[^/?#]+|app:\/\/)\/(_next\/static\/chunks\/[\w.-]{1,100}\.js)(?:[?#]|$)/;
// The server's scripts have no address of their own. It names them as files, in one folder, wherever that is on the computer.
const SERVER_SCRIPT = /^(?:app:\/\/\/worker\/|(?:file:\/\/)?\/(?:[^?#]*\/bundle\/)?)?((?:[\w-]{1,60}\/){0,6}[\w.~-]{1,200}\.m?js)$/;

/** Which of our scripts it was. A page's own address, or anybody else's script, is only "other". */
export function safeFile(file: string | undefined): string {
  const page = PAGE_SCRIPT.exec(file ?? "")?.[1];
  if (page) return `app:///${page}`;
  const server = SERVER_SCRIPT.exec(file ?? "")?.[1];
  return server ? `app:///worker/${server}` : OTHER_FILE;
}
export const isOurs = (file: string | undefined): boolean => file !== undefined && file !== OTHER_FILE;

const FUNCTION_NAME = /^[\w$.<>[\] ]{1,100}$/;
const ROUTE_WORD = /^(?:[a-z]+(?:-[a-z]+)*|v\d)$/;
const API = "api";

/** An address with every part that is not fixed by the code put away: an id, a year or a family link's token becomes a star. */
export function safeRoute(route: string): string {
  const parts = (route.split(/[?#]/)[0] ?? "").split("/").filter(Boolean);
  // Outside the API what follows the first word may be anything a member was sent, a family link's token among it.
  const fixed = (part: string, index: number) => ROUTE_WORD.test(part) && (index === 0 || parts[0] === API);
  return `/${parts.map((part, index) => (fixed(part, index) ? part : "*")).join("/")}`;
}

const CODE = /^(?:[0-9A-Z]{5}|PGRST\d{3}|[a-z]+(?:_[a-z]+){1,6})$/;
/** The short code a database or the sign-in service gives a failure. */
export const safeCode = (code: unknown): string | undefined => (typeof code === "string" && CODE.test(code) ? code : undefined);

const cleanFrame = ({ filename, function: name, lineno, colno }: DiagnosticFrame): DiagnosticFrame => {
  const file = safeFile(filename);
  return { filename: file, function: name && FUNCTION_NAME.test(name) ? name : NO_NAME, lineno, colno, in_app: isOurs(file) };
};

function cleanError({ type, value, stacktrace }: DiagnosticError, filedUnder: string): DiagnosticError {
  const name = type === filedUnder ? filedUnder : safeType(type);
  const frames = stacktrace?.frames?.slice(-DIAGNOSTIC_LIMITS.frames).map(cleanFrame);
  return { type: name, value: safeMessage(name, value), ...(frames?.length ? { stacktrace: { frames } } : {}) };
}

function cleanTags({ area, side, step, status, code, route, count }: DiagnosticTags): DiagnosticTags {
  const known = safeCode(code);
  return { area, side, ...(step && { step }), ...(status && { status }), ...(known && { code: known }), ...(route && { route: safeRoute(route) }), ...(count && { count: Math.trunc(count) }) };
}

// A screen's own errors are told apart by where in the code they happened, which Sentry does better itself.
const SORTED_BY_PLACE: readonly DiagnosticArea[] = ["screen", "promise"];

// Sentry writes once for each name it files under. An alert is filed by the day, so the same thing tomorrow is written about again.
const DAY_S = 86_400;
const dayOf = (area: DiagnosticArea, timestamp: number) => (isAlert(area) ? [Math.floor(timestamp / DAY_S)] : []);

/** The same report, made again from the list alone. */
export function cleanDiagnosticEvent(event: DiagnosticEvent): DiagnosticEvent {
  const tags = cleanTags(event.tags);
  const { area, step, status, code, route } = tags;
  const values = event.exception.values.slice(-DIAGNOSTIC_LIMITS.errors).map((error) => cleanError(error, DIAGNOSTIC_FAILURES[area]));
  const kind = values.at(-1)?.type;
  return {
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: "javascript",
    level: "error",
    release: event.release,
    environment: event.release === LOCAL_RELEASE ? LOCAL_RELEASE : "production",
    tags,
    ...(SORTED_BY_PLACE.includes(area) ? {} : { fingerprint: [area, step, status, code, route, kind, ...dayOf(area, event.timestamp)].map((part) => String(part ?? "")) }),
    exception: { values },
    ...(event.breadcrumbs?.length
      ? { breadcrumbs: event.breadcrumbs.slice(-DIAGNOSTIC_LIMITS.crumbs).map(({ category, timestamp }) => ({ category, timestamp })) }
      : {}),
  };
}
