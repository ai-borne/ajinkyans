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

/** Room for any answer a member picks from a few. */
const SMALL_BODY_BYTES = 1024;

/** What a small request says, or null when it is too large or is no JSON. No more than its first bytes are ever read. */
export async function smallJson(request: Request): Promise<unknown> {
  if (!request.body || saysTooLarge(request, SMALL_BODY_BYTES)) return null;
  return new Response(limitedBody(request.body, SMALL_BODY_BYTES)).json().catch(() => null);
}
