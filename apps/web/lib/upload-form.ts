import { MAX_COPY_BYTES, MAX_UPLOAD_REQUEST_BYTES, PHOTO_IMAGE_VARIANTS, UPLOAD_COPY_TYPE, type PhotoCopies } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";

type Refused = { ok: false; status: 400 | 413; error: string };

// The body, cut off with an error as soon as it passes the limit, for a request that does not say how long it is.
function limited(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  let read = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      read += chunk.byteLength;
      if (read > MAX_UPLOAD_REQUEST_BYTES) controller.error(new Error("upload is too large"));
      else controller.enqueue(chunk);
    },
  });
  return body.pipeThrough(limit);
}

// Reads the form of an upload without ever holding more than one upload's worth of it in memory. A request that says it
// is too big is refused before any of it is read; a body cannot be longer than the length it gives.
export async function readUploadForm(request: Request): Promise<{ ok: true; form: FormData } | Refused> {
  const length = request.headers.get("content-length");
  if (Number(length ?? 0) > MAX_UPLOAD_REQUEST_BYTES) {
    return { ok: false, status: 413, error: apiErrors.tooLarge };
  }
  try {
    const known = length !== null || request.body === null;
    const source = known ? request : new Response(limited(request.body!), { headers: request.headers });
    return { ok: true, form: await source.formData() };
  } catch {
    return { ok: false, status: 400, error: apiErrors.outdatedPage };
  }
}

// The three files of one photograph. A page opened before the phone made the copies sends one file, so it is told to reload.
export async function readUploadCopies(form: FormData): Promise<{ ok: true; copies: PhotoCopies<Uint8Array> } | Refused> {
  const files = PHOTO_IMAGE_VARIANTS.map((name) => [name, form.get(name)] as const);
  const sent: [string, Uint8Array][] = [];
  for (const [name, file] of files) {
    if (!(file instanceof File)) return { ok: false, status: 400, error: apiErrors.outdatedPage };
    if (file.size > MAX_COPY_BYTES[name]) return { ok: false, status: 400, error: apiErrors.tooLarge };
    if (file.type !== UPLOAD_COPY_TYPE) return { ok: false, status: 400, error: apiErrors.badImage };
    sent.push([name, new Uint8Array(await file.arrayBuffer())]);
  }
  return { ok: true, copies: Object.fromEntries(sent) as PhotoCopies<Uint8Array> };
}
