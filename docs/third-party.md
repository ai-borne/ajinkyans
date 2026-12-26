# Code by others that is sent to members' devices

Most packages the app uses are under licences that ask only for their notice to be kept. One asks for more.

## libheif-js

Opens a HEIC, the kind of photograph an iPhone takes, on a phone or computer whose browser cannot (`apps/web/lib/heic-decoder.ts`).

| | |
|---|---|
| Package | [`libheif-js`](https://github.com/catdad-experiments/libheif-js) at the exact version in `apps/web/package.json`, unchanged |
| Holds | [libheif](https://github.com/strukturag/libheif) and [libde265](https://github.com/strukturag/libde265), by Dirk Farin and others (struktur AG), built by [libheif-emscripten](https://github.com/catdad-experiments/libheif-emscripten) |
| Licence | [LGPL 3.0](https://www.gnu.org/licenses/lgpl-3.0.html), also in the package as `libheif-wasm/LICENSE` |
| Sent as | Two files of its own, only when a photograph needs it: the script of its worker, which names the licence, and `libheif.wasm` |

What the licence asks for, and how it is met:

- **Say that it is used, and under which licence.** This page, and the first line of the worker's script.
- **Give its source.** The links above. It is not changed here.
- **Let anyone put their own version in its place.** Swap the package in `apps/web/package.json` and build. Nothing else knows it but `lib/heic-worker.ts` and `lib/heic-web-parts.ts`.

## Before taking in a new version

1. Read what the new [libheif](https://github.com/strukturag/libheif/releases) fixes. Its fixes are often about files made to do harm, so take them in soon. `pnpm audit` does not report on the C++ code inside a package.
2. Keep the version exact, and run `lib/heic-picture.test.ts`, which gives the real decoder real, broken and altered files.
3. Run `e2e/member-heic.spec.ts`, which runs it in the browsers under the policy it has on the live site.
