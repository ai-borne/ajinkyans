import { copy } from "@/content/copy";
import { deviceConnection, type DeviceConnection } from "./connection";
import { deviceTimers, type Timers } from "./timers";

// The parts of XMLHttpRequest the sender uses. A plain object with these can stand in for it in a test.
export type RequestLike = {
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  send(body: FormData): void;
  abort(): void;
  upload: { onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null };
  onload: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
  status: number;
  responseText: string;
};

export type SendResult = { ok: boolean; status: number; payload: unknown };

/** A send with no movement for this long is cut off: no more bytes gone, or no answer once they all are. */
export const SEND_STALLS_AFTER_MS = 60_000;

// A path on this site only. Not a full address, not "//host", not a script address.
const SAME_SITE_PATH = /^\/(?!\/)/;

function parse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

// Posts a form and reports the bytes sent as they go, which `fetch` cannot do. The browser sets the form's own
// content type. Nothing is read from or written to storage, and the request goes to this site only. A send that cannot
// arrive, because it has stalled or the phone is offline, fails like a dropped one.
export function sendWithProgress(input: {
  url: string;
  body: FormData;
  headers?: Record<string, string>;
  onProgress?: (loaded: number, total: number) => void;
  createRequest?: () => RequestLike;
  connection?: DeviceConnection;
  timers?: Timers;
  /** The member's own end to it, such as signing out. */
  signal?: AbortSignal;
}): Promise<SendResult> {
  if (!SAME_SITE_PATH.test(input.url)) return Promise.reject(new Error("Uploads go to a path on the same site only"));
  if (input.signal?.aborted) return Promise.reject(new Error(copy.upload.failed));
  const request = (input.createRequest ?? (() => new XMLHttpRequest() as unknown as RequestLike))();
  const { connection = deviceConnection(), timers = deviceTimers() } = input;
  return new Promise<SendResult>((resolve, reject) => {
    const cutOff = () => request.abort();
    const stopWatching = connection.watch(() => connection.now().offline && cutOff());
    input.signal?.addEventListener("abort", cutOff);
    let furthest = 0;
    let callOff = timers.after(SEND_STALLS_AFTER_MS, cutOff);
    const ended = () => {
      callOff();
      stopWatching();
      input.signal?.removeEventListener("abort", cutOff);
    };
    request.open("POST", input.url);
    for (const [name, value] of Object.entries(input.headers ?? {})) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.loaded > furthest) {
        furthest = event.loaded;
        callOff();
        callOff = timers.after(SEND_STALLS_AFTER_MS, cutOff);
      }
      if (event.lengthComputable) input.onProgress?.(Math.min(event.loaded, event.total), event.total);
    };
    request.onload = () => {
      ended();
      const status = request.status;
      resolve({ ok: status >= 200 && status < 300, status, payload: parse(request.responseText) });
    };
    const failed = () => {
      ended();
      reject(new Error(copy.upload.failed));
    };
    request.onerror = failed;
    request.onabort = failed;
    request.send(input.body);
  });
}
