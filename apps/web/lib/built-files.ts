// Where the build puts its files. It imports nothing, because the Cloudflare command line reads it too, where the "@/" paths do not work.
export const BUILT_FOLDER = "_next/static";
/**
 * The scripts of the workers that pages start, which vinext puts here, and what they run: the HEIC decoder. The site's own worker (worker.ts)
 * answers for these itself, to send them with a policy of their own.
 */
export const WORKERS_FOLDER = `${BUILT_FOLDER}/workers`;
