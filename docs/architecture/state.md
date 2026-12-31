# Who owns each piece of state

Every piece of state has one owner. Screens and view-models ask the owner; nothing else keeps a second copy. The Android and
iPhone apps (Capacitor) run the same screens and view-models, so only what sits behind an interface changes for them.

Paths are under `apps/web` unless they start with `packages/`.

## What the server knows

| State | Owner | In the apps |
| --- | --- | --- |
| Posts, photographs, profiles, notices, the review queue | The database, read through the queries in `packages/core/src/queries.ts` and `/api/v1`, and remembered for the visit by TanStack Query (`lib/query-client.ts`) | The same |
| When a list is read again | `view-models/use-lists-changed.ts`, called by whatever changed it | The same |
| The pages of the Feed, Batch and Me, for 5 minutes, so that going back to one asks the server for nothing | The framework, told by `lib/kept-tabs.ts`. `router.refresh()` after a save drops them. A first tap asks for the page and its list together (`view-models/use-member-tabs.ts`) | Not needed where the screens are in the app itself |
| Whether the photographs of an open Feed or Batch are still there when the member comes back to it | `packages/core/src/open-list-check.ts` decides when to ask, about which and how often; `view-models/use-when-gone.ts` asks `POST /api/v1/photos/gone` and starts the list again once nothing is open over it. What is in sight is `lib/photos-on-screen.ts` | The same rule and the same question. An app's own list knows what is in sight |
| Pages of a list, and the rest of a long post | `view-models/use-photo-pages.ts`, `view-models/use-rest-of-posts.ts` | The same |
| The member's own likes, before the server has answered | `view-models/use-likes.ts` | The same |
| Who is signed in | The server, by the session cookie. A screen is told; it never works it out | The same cookie, through `/auth/callback` |

## What the device keeps between visits

Each is behind one interface. The website's version is in a file of its own, and one line chooses it.

| State | Interface | Website | Apps |
| --- | --- | --- | --- |
| Photographs already seen | `lib/device-photos.ts`: open, save, get, ids, forget, clear, clear on sign-out | `lib/device-photos-web.ts`, with the service worker (`public/sw.js`) keeping and answering | Their own version on the phone's file storage. An iPhone app's screens cannot count on a service worker |
| The member's own photographs that are not sent yet: the smaller copies, with the location already removed, the words typed with them, and the key and post each belongs to | `lib/upload-store.ts`: open, keep, reword, copies, count, forget, let go, clear, clear on sign-out | `lib/upload-store-web.ts`, on the browser's database and locks (`lib/unsent-records.ts`). It holds a lock for each photograph a page is sending, so two open pages never send the same one | Their own version on the phone's file storage |
| A sign-out that the sign-in service did not confirm, for `UNFINISHED_SIGN_OUT_DAYS` | `POST /api/v1/auth/sign-out`: with a sign-in in the header it signs out, without one it finishes what is left. Its two addresses, its waits and what the server answers are in `packages/core/src/sign-out.ts` | A cookie only the server can read (`lib/unfinished-sign-out.ts`). The page knows only that there is one, and whether it can still be opened | The same cookie, kept by the app's own requests. Asked without a sign-in, or it would sign out whoever is there now |
| Grid or Single | `lib/photo-layout-store.ts`: read, write | `lib/photo-layout-cookie.ts`. A cookie, so the server draws the right layout first (`lib/photo-layout-server.ts`) | The phone's own settings. A packaged app draws its first screen on the device and asks `read()` before it does |
| Whether the member has been told in full how photographs are kept | `lib/privacy-note.ts`, which is handed the storage it uses | The browser's local storage: only that it was told, and nothing about the member | The same |
| Light, Dark or System | `lib/theme.ts`, which is handed the storage it uses | The browser's local storage, read before the first paint by `lib/theme-script.ts` | The same: an app's screens have local storage too |

When a session ends, however it ends, both kinds of photograph go together, through `lib/clear-device.ts`. A signed-out page must stay
light, so it clears them through `lib/clear-device-photos.ts` and `lib/clear-unsent-photos.ts`, and not the whole interfaces.

When the app opens, once the first photograph is on the screen, and when it comes back after a while, it asks the server which of the
photographs it keeps the member may not see any more, and wipes those (`lib/kept-photos-check.ts`). After many questions it waits longer. Only a clear answer wipes anything.

Photographs that are not sent yet are kept for `UNSENT_PHOTO_DAYS` (`packages/core/src/device-photos.ts`). Older ones, and any another
member left, go the next time the store is opened. The store sends nothing, and neither does the service worker: only an open page
does, and it can show the member a check when the server wants one.

## What lasts only while a screen is open

| State | Owner | In the apps |
| --- | --- | --- |
| Which photograph is open, and the step back that closes it | `view-models/use-lightbox.ts` | The same. Android's back button is the same step back |
| The open viewer: zoom, where the photograph has been dragged to, controls shown or hidden, whether the full-size copy is wanted | `view-models/use-viewer.ts` | The same |
| Whether the top bar is out of the way over photographs | `view-models/use-top-bar.ts`, by the rule in `lib/bar-scroll.ts` | The same |
| What the top bar's photograph buttons do on the screen that is open, and how many filters are on | The screen, which tells the bar through `view-models/use-photo-tools.ts`. Which buttons there are is worked out from the address (`lib/photo-screen.ts`), so the server draws them. The filters themselves stay in `view-models/use-archive.ts` | The same |
| Sheets and menus | `view-models/use-sheet.ts`, `view-models/use-menu.ts` | The same |
| What is typed into a form | That form's view-model (`use-report.ts`, `use-profile-edit.ts` and so on) | The same |
| Whether a change is still unsaved, and the question before leaving it | `view-models/use-unsaved-changes.ts`, told by the form's view-model. What notices that the member is leaving is behind `lib/leave-guard.ts` | The same. The website's version (`lib/leave-guard-web.ts`) adds one step to the history, so Android's back button is stopped in the same way. Closing the app is not: only a browser can ask then |
| The Settings list, while an outline that has none is on screen | `view-models/use-settings-list.ts`. What is in it is `lib/settings-sections.ts` | The same |

## The upload, which outlasts the screens

There is one upload for the whole visit. It lives in the member layout (`view-models/use-upload-host.ts`, drawn by
`components/upload-host.tsx`), so it goes on while the member looks at other tabs, and the sheet opens over any of them. A screen only
knocks on its door (`components/upload-door.ts`): ask for photographs and open the sheet once some are chosen, open the sheet at once,
say whose photographs these are, end it all, or be told that some were added (`view-models/use-when-added.ts`).

The sheet closes when the member posts. From then on the band under the header says how far the upload is and leads back to whatever
needs the member, and a message says how it ended (`components/upload-news.tsx`). Messages about how a send went come at the
bottom of the screen, off the new photographs at the top; all others come under the header (`lib/upload-message.ts`).

| State | Owner | In the apps |
| --- | --- | --- |
| Photographs chosen for sending, the addresses of their pictures (the chosen file, and its small copy once made, for a phone that cannot draw the file), and how each send went, with what can be done about one that did not work (`lib/upload-failure.ts`) | `view-models/use-upload-queue.ts` | The same |
| Before Post: the copies and the date of a photograph that the phone cannot draw, made ready as soon as its tile says so, one at a time. In memory only, up to `EARLY_COPIES_MAX_BYTES` (`packages/core/src/constants.ts`); past that only its picture stays and Post opens it again. Never in `lib/upload-store.ts`, whose photographs are sent by themselves at the next opening | `view-models/early-copies.ts`, kept in step with the list by `view-models/use-early-copies.ts` | The same. It uses the app's own resizer and decoder (`lib/photo-resizer.ts`, `lib/heic-decoder.ts`). Where the phone draws every photograph it does nothing |
| The bytes sent of each photograph, and which ones wait to be tried again | `view-models/use-upload-transfer.ts` | The same |
| What a send does on a bad line: how many times each photograph was tried, whether the line has struggled, what is being waited for | `lib/upload-recovery.ts`, made by `view-models/use-upload-submit.ts` for each attempt and ended with it | The same |
| The key, the words and the post of each photograph being sent | `lib/upload-jobs.ts`, owned by `view-models/use-upload-submit.ts` | The same |
| Which photographs are ready to send and safe on the device | `view-models/upload-copies.ts`, which keeps them in `lib/upload-store.ts` | The same |
| Whether everything waits for a check that a person is there, which the server asks for past `UPLOAD_HOUR_LIMIT` or `UPLOAD_DAY_LIMIT` photographs (`packages/core/src/constants.ts`) | `view-models/use-upload-check.ts`, asked by `lib/upload-recovery.ts`. Drawn only at the top of the upload sheet (`components/upload-check.tsx`) | The same |
| How far the upload is, for the band under the header, sign-out and account deletion | `lib/upload-status.ts`, told by `view-models/use-upload.ts`. A notice of the rows above, not a second copy of them | The same |

Closing the page ends it, and the next opening goes on with whatever `lib/upload-store.ts` kept. Everything in the other tables above is
lost when its screen goes, on purpose.

## What the device can do

Not state, but the same pattern.

| What | Interface | Website | Apps |
| --- | --- | --- | --- |
| Sharing and copying | `lib/native-share.ts` | In the same file | The phone's own share sheet |
| The member's own photographs, to choose some to add | `lib/photo-source.ts`: choose up to so many, straight from a tap | `lib/photo-source-web.ts`, the browser's file chooser | The phone's own picker, handing over files with the date they were taken still in them |
| The line: offline, data-saver, slow, and when it goes or comes back | `lib/connection.ts`. Screens follow it through `view-models/use-offline.ts` | `lib/connection-web.ts`. Safari tells only whether there is a line, so after a photograph that did not get through a send goes one at a time | The phone's network service |
| The place in the page: how far down it is, being told when that changes, whether the top is near, and going there | `lib/page-top.ts` | In the same file | The app's own list |
| Proving that a person is there, for sign-in, vouches, account deletion and the rare check of an upload | `lib/human-check.ts`: get it ready, then draw it, and it hands over what the server verifies | `lib/human-check-web.ts`, Cloudflare's Turnstile | Play Integrity on Android, App Attest on an iPhone, with a way of their own to verify it beside `lib/turnstile.ts` |
| Waiting a while | `lib/timers.ts` | `lib/timers-web.ts` | The same, until sending goes on behind a closed app: the phone's own background tasks then |
| Telling us that something broke | `lib/diagnostics.ts`: report, note a step, say the version, watch for what nobody caught | `lib/diagnostics-web.ts`, which fetches the rest (`lib/diagnostics-sentry.ts`) only after something broke, and sends it to our own address | Sentry's kit for phones, in the same Sentry project. What a report may say is in `packages/core/src/diagnostics.ts` for all of them |

## Adding a version for an app

1. Write the app's version of the interface in a file of its own.
2. Run the shared suite against it: `screen-test/device-photos-contract.ts`, `screen-test/upload-store-contract.ts`, `screen-test/photo-layout-contract.ts`, `screen-test/connection-contract.ts`, `screen-test/timers-contract.ts` or `screen-test/diagnostics-contract.ts`. The website's versions pass the same suites, each in the `lib/…-contract.test.ts` of the same name.
3. Change the one line that chooses the version, at the end of the interface's file.

`lib/state-boundary.test.ts` fails if a screen or a view-model imports a website version, or uses the service worker, a cookie,
the browser's storage or its word on the line itself.
