# The Feed in the server's first answer (results)

Since this change, opening the Feed or a Batch page by its address brings the first photographs in the server's own answer. Before, the page came empty, and its script then asked the database for them.

## Server work per request

23 December 2026, one computer: the old and new builds on the same made-up database, replaying the browser's own requests, 3 rounds of 400. This is the CPU time of the local Workers runtime (the middle round), not Cloudflare's own figure.

| Request | Before | After | Page size, compressed |
|---|---|---|---|
| Feed, opened by its address | 5.0 ms | 6.3 ms | 7.1 KB, now 10.2 KB |
| Batch, opened by its address | 5.0 ms | 6.0 ms | 8.0 KB, now 10.1 KB |
| Feed, tab tap | 3.2 ms | 3.5 ms | 3.7 KB, now 4.5 KB |
| Batch, tab tap | 3.1 ms | 3.4 ms | 4.0 KB, now 4.8 KB |
| Me, tab tap | 3.1 ms | 3.4 ms | 3.9 KB, the same |
| Settings, tab tap | 3.3 ms | 3.4 ms | 4.2 KB, the same |
| Home, signed out | 3.4 ms | 3.5 ms | 6.3 KB, the same |

Me, Settings and Home did not change, so their 0.1 to 0.3 ms is the spread between runs, and the tab taps are inside it. The page asks the database for the photographs once, as before, but from the server.

## Correction: the two reads ran one after the other

This page first said that the server reads the photographs at the same time as the member's own facts. On the live site it did not. On a Pixel 9, in 6 loads of 6, the server's total was exactly the two reads added together:

| | Middle of 6 |
|---|---|
| The member's own facts (`viewer_context`) | 167 ms |
| The photographs (`feed_photos`) | 140 ms |
| Server total | 326 ms |

The layout around every member page waited for the member's facts before the page's own layout could begin. The tests only checked that each read happened once. A photograph's own page had the same fault.

The layout no longer waits, so both reads start together on Feed, Batch and a photograph's own page. A browser test now signs in as a member whose two answers are given out only if the server asks for both at once, and it fails on the earlier version.

Measured on the live site after the fix, on the same phone, in 6 loads of 6 the server's total was the longer of the two reads and not their sum:

| | Middle of 6 |
|---|---|
| The member's own facts (`viewer_context`) | 125 ms |
| The photographs (`feed_photos`) | 128 ms |
| Server total | 128 ms |

One after the other, the same two reads would have taken about 250 ms.

## On the phone: the new baseline

**The baseline**, 23 December 2026, with both changes live. Pixel 9, Chrome, mobile data (LTE), cache off, 6 loads, 7 photographs:

| | Middle of 6 | Fastest | Slowest |
|---|---|---|---|
| First byte | 919 ms | 686 ms | 1,249 ms |
| First photograph asked for | 954 ms | 724 ms | 1,282 ms |
| First paint | 1,714 ms | 1,124 ms | 2,464 ms |
| First photograph here | 2,222 ms | 1,495 ms | 3,109 ms |

The server takes about 128 ms of the first byte. The rest is the mobile network, which is also why the loads differ so much. The first deploy's 614 ms was measured with the Worker running in Mumbai, so it is not a fair comparison.

Earlier the same day on Wi-Fi, before the two reads overlapped (the middle of 6 loads, 8 photographs):

| | Time |
|---|---|
| First byte | 678 ms |
| First photograph asked for | 716 ms |
| First paint | 966 ms |
| First photograph here | 1,226 ms |

To measure it again, as in [the first deploy's results](first-deploy-results.md) (a Pixel 9, mobile data, cache off, the median of 6 loads):

1. Connect the phone to the computer by USB, with USB debugging on, and open `https://ajinkyans.com/archive` in Chrome on the phone, signed in.
2. In Chrome on the computer, open `chrome://inspect/#devices` and choose **inspect** under that page.
3. In the **Network** tab, tick **Disable cache**.
4. Reload the page, wait for the photographs, paste this into the **Console** and note the three numbers. Do it 6 times.

```js
(() => {
  const page = performance.getEntriesByType("navigation")[0];
  const pictures = performance.getEntriesByType("resource").filter(({ name }) => /\/photos\/[^/]+\/image\//.test(name));
  const ms = Math.round;
  return { firstByte: ms(page.responseStart), firstPhotographAsked: ms(Math.min(...pictures.map((each) => each.startTime))), firstPhotographHere: ms(Math.min(...pictures.map((each) => each.responseEnd))) };
})();
```

It reads only times. It does not read or show the sign-in.

## Found on the way, not changed here

The first tap back to the screen that was opened by its address shows nothing new until the server answers: 733 ms on mobile data and 464 ms on Wi-Fi. The other 22 of the 24 timed taps showed their title in 28 to 70 ms. In a separate check, one tap on Settings soon after Me was opened by its address took about a second; it was not looked into. The framework fetches the outlines of the other tabs ahead, but not the one for the screen already open. The build before this change does the same.
