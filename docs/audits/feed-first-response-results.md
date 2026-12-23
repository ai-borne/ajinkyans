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

Me, Settings and Home did not change, so their 0.1 to 0.3 ms is the spread between runs, and the tab taps are inside it. The page asks the database for the photographs once, as before, but from the server and at the same time as the member's own facts.

## On the phone: the new baseline

Not measured yet: it needs the live site. To measure it, as in [the first deploy's results](first-deploy-results.md) (a Pixel 9, mobile data, cache off, the median of 6 loads):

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
