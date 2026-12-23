/// <reference types="vite/types/importMeta.d.ts" />

// True only on the development server. Vite hands import.meta.hot to code it serves there, and writes undefined in its place
// in every build, whatever NODE_ENV or the mode is (lib/dev-server.test.ts builds this file to prove it).
export const DEV_SERVER = import.meta.hot !== undefined;
