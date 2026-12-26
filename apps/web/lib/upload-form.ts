import { MAX_COPY_BYTES, MAX_UPLOAD_REQUEST_BYTES, PHOTO_IMAGE_VARIANTS, UPLOAD_COPY_TYPE, type PhotoCopies } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { limitedBody, saysTooLarge } from "./limited-body";

type Refused = { ok: false; status: 400 | 413; error: string };

// Reads the form of an upload without ever holding more than one upload's worth of it in memory. A request that says it
// is too big is refused before any of it is read; a body cannot be longer than the length it gives.
export async function readUploadForm(request: Request): Promise<{ ok: true; form: FormData } | Refused> {
  if (saysTooLarge(request, MAX_UPLOAD_REQUEST_BYTES)) {
    return { ok: false, status: 413, error: apiErrors.tooLarge };
  }
  try {
    const known = request.headers.has("content-length") || request.body === null;
    const source = known ? request : new Response(limitedBody(request.body!, MAX_UPLOAD_REQUEST_BYTES), { headers: request.headers });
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
