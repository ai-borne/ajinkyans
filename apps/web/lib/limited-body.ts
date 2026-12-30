import { JSON_BODY_MAX_BYTES } from "@ajinkyans/core";

/** The body, cut off with an error as soon as it passes the limit, for a request that does not say how long it is. */
export function limitedBody(body: ReadableStream<Uint8Array>, most: number): ReadableStream<Uint8Array> {
  let read = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      read += chunk.byteLength;
      if (read > most) controller.error(new Error("the body is too large"));
      else controller.enqueue(chunk);
    },
  });
  return body.pipeThrough(limit);
}

/** Whether a request says itself that its body is too large, so that none of it need be read. */
export const saysTooLarge = (request: Request, most: number): boolean => Number(request.headers.get("content-length") ?? 0) > most;

type Schema<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false } };
export type JsonBody<T> = { ok: true; data: T } | { ok: false; status: 400 | 413 };

/**
 * The one way a route reads JSON. No more than JSON_BODY_MAX_BYTES are ever read, and what comes back is only what the schema names: the
 * schemas in packages/core refuse a field that nobody asked for. A refusal holds the status to answer with; the words are the route's own.
 */
export async function readJson<T>(request: Request, schema: Schema<T>): Promise<JsonBody<T>> {
  if (saysTooLarge(request, JSON_BODY_MAX_BYTES)) return { ok: false, status: 413 };
  if (!request.body) return { ok: false, status: 400 };
  const text = await new Response(limitedBody(request.body, JSON_BODY_MAX_BYTES)).text().catch(() => null);
  if (text === null) return { ok: false, status: 413 };
  const read = schema.safeParse(parsed(text));
  return read.success ? { ok: true, data: read.data } : { ok: false, status: 400 };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
