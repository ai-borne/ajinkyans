import { WORKERS_FOLDER } from "./built-files.ts";

/** Cloudflare's store of the files of the build. */
export type Assets = { fetch: (request: Request) => Promise<Response> };

const FOR_GOOD = "public, max-age=31536000, immutable";

export const isWorkerFile = (pathname: string): boolean => pathname.startsWith(`/${WORKERS_FOLDER}/`);

/**
 * A script that a page starts as a worker, or what that worker runs. Cloudflare answers for the other scripts itself, but these need the
 * policy they run under (lib/security-headers.ts), so they come through here (runWorkerFirst in cloudflare.config.ts). Null for any other
 * address, and for a file that is not there: the framework's answer to that is one no phone keeps.
 */
export async function workerFile(request: Request, assets: Assets): Promise<Response | null> {
  if (request.method !== "GET" || !isWorkerFile(new URL(request.url).pathname)) return null;
  const answer = await assets.fetch(request);
  if (!answer.ok && answer.status !== 304) return null;
  const headers = new Headers(answer.headers);
  headers.set("cache-control", FOR_GOOD);
  return new Response(answer.body, { status: answer.status, headers });
}
