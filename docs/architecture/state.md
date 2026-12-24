# Who owns each piece of state

Every piece of state has one owner. Screens and view-models ask the owner; nothing else keeps a second copy. The Android and
iPhone apps (Capacitor) run the same screens and view-models, so only what sits behind an interface changes for them.

Paths are under `apps/web` unless they start with `packages/`.

## What the server knows

| State | Owner | In the apps |
| --- | --- | --- |
| Posts, photographs, profiles, notices, the review queue | The database, read through the queries in `packages/core/src/queries.ts` and `/api/v1`, and remembered for the visit by TanStack Query (`lib/query-client.ts`) | The same |
| When a list is read again | `view-models/use-lists-changed.ts`, called by whatever changed it | The same |
| Pages of a list, and the rest of a long post | `view-models/use-photo-pages.ts`, `view-models/use-rest-of-posts.ts` | The same |
| The member's own likes, before the server has answered | `view-models/use-likes.ts` | The same |
| Who is signed in | The server, by the session cookie. A screen is told; it never works it out | The same cookie, through `/auth/callback` |

## What the device keeps between visits

Each is behind one interface. The website's version is in a file of its own, and one line chooses it.

| State | Interface | Website | Apps |
| --- | --- | --- | --- |
| Photographs already seen | `lib/device-photos.ts`: open, save, get, forget, clear, clear on sign-out | `lib/device-photos-web.ts`, with the service worker (`public/sw.js`) keeping and answering | Their own version on the phone's file storage. An iPhone app's screens cannot count on a service worker |
| Grid or Single | `lib/photo-layout-store.ts`: read, write | `lib/photo-layout-cookie.ts`. A cookie, so the server draws the right layout first (`lib/photo-layout-server.ts`) | The phone's own settings. A packaged app draws its first screen on the device and asks `read()` before it does |
| Light, Dark or System | `lib/theme.ts`, which is handed the storage it uses | The browser's local storage, read before the first paint by `lib/theme-script.ts` | The same: an app's screens have local storage too |

A signed-out page must stay light, so it clears the photographs through `lib/clear-device-photos.ts` and not the whole interface.

## What lasts only while a screen is open

| State | Owner | In the apps |
| --- | --- | --- |
| Which photograph is open, and the step back that closes it | `view-models/use-lightbox.ts` | The same. Android's back button is the same step back |
| The open viewer: zoom, where the photograph has been dragged to, controls shown or hidden, whether the full-size copy is wanted | `view-models/use-viewer.ts` | The same |
| Sheets and menus | `view-models/use-sheet.ts`, `view-models/use-menu.ts` | The same |
| Photographs chosen for sending, and how each send went | `view-models/use-upload-queue.ts` | The same |
| What is typed into a form | That form's view-model (`use-upload.ts`, `use-report.ts`, `use-profile.ts` and so on) | The same |

Leaving the page loses all of it, on purpose. Phase 11 lets a send go on after the screen closes. The photographs waiting to be
sent then belong to one new interface, `lib/upload-store.ts`, built like the ones above: the website's version in its own file, a
contract suite, and no screen or view-model importing the website's version.

## What the device can do

Not state, but the same pattern: `lib/native-share.ts` (sharing and copying), `lib/connection.ts` (offline, data-saver, slow).

## Adding a version for an app

1. Write the app's version of the interface in a file of its own.
2. Run the shared suite against it: `screen-test/device-photos-contract.ts` or `screen-test/photo-layout-contract.ts`. The website's versions pass the same suites (`lib/device-photos-contract.test.ts`, `lib/photo-layout-contract.test.ts`).
3. Change the one line that chooses the version, at the end of the interface's file.

`lib/state-boundary.test.ts` fails if a screen or a view-model imports a website version, or uses the service worker, a cookie or
the browser's storage itself.
