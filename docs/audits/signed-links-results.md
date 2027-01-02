# Signed links, shared copies and reading ahead (results)

Three changes to how fast a photograph that is new to the member arrives, and a check of photograph sizes that came first. **On a real phone the gain is clear, so all three stay**: a picture now takes 4 ms on the server instead of 373 ms, and the first photograph is on the phone about 0.3 seconds sooner. The numbers and how they were taken are at the end.

## Photograph sizes, checked first

The live bucket on 24 December 2026, read only: 9 photographs, every small copy a JPEG.

| Copy | Smallest | Middle | Largest | Aim |
|---|---|---|---|---|
| Thumbnail (480 px) | 16 KB | 34.8 KB | 75.7 KB | 30 to 50 KB |
| Screen copy (1600 px) | 16.7 KB | 273.5 KB | 612.8 KB | sized to the screen |

Three of the 9 thumbnails were over the aim: 62.1, 71.6 and 75.7 KB.

**Changed.** A thumbnail is now made at quality 80 and, if it is over 50 KB, again at a lower quality until it fits, down to 50. If even that is over, the lightest one is kept. The repair command (`backfill:thumbnails`) makes the stored ones that are too heavy again, by the same rule. It has to be run once for the three above.

**WebP not used.** JPEG reaches the aim. WebP would need two things this phase was not to add: a database migration, because the database accepts only `thumb.jpg` as a thumbnail's name, and a new package, because Safari cannot make a WebP from a picture, so photographs added on an iPhone would still be JPEG.

**Screen copies stay at 1600 px.** An upright photograph fills a modern phone's width at about 1,100 to 1,300 real pixels, and a tablet or laptop uses all 1,600. A second, smaller screen copy would mean a fourth file for each photograph, and so a migration.

## What changed on the way to a photograph

| Step | Before | Now |
|---|---|---|
| The sign-in is checked on the server | every picture | every picture |
| The database is asked who may see it | every picture | not when the picture's address carries a good link |
| The file is read from storage (R2) | every picture | not when this data centre already has a copy |
| The next page of the list is read | when "Load more" is tapped | once the page before it is drawn |

- **Signed links.** The Feed, a Batch page and Me read their pages from `/api/v1/feed`. The database decides what is in a page, and each card then gets a link signed for that member, photograph and version, which works for a few minutes (`PHOTO_LINK_SECONDS` in `lib/photo-link.ts`). It opens the thumbnail and the screen copy, never the original. With any other address the database is asked, as before, so an old link still shows its photograph to a member who may see it.
- **Copies at the edge.** A thumbnail or screen copy that one member was sent is kept in that Cloudflare data centre for up to a day and sent to the next member from there. Its name is its size, photograph and version, with no member and no link in it. It is looked for only after a good link or the database's yes.
- **Reading ahead.** Only the next page's cards are read, not their pictures, and only one page ahead. It does not happen offline, with data-saver on, or on a line the browser calls 2G. Safari does not report the last two. What the browser calls "3g" is not counted as slow: Chrome goes by the time a round trip takes, and called a Pixel 9 in India "3g" in 3 loads of 6 on ordinary Wi-Fi and in 5 of 6 on mobile data.

## Checked on this computer

The real build on the made-up database, in the engines of Chrome and Safari:

- All the Feed's pictures, on both pages, made **no** database look-up.
- With storage emptied, the next member's picture still came, from the edge.
- With the server held, "Load more" showed the next page at once.

**The cost.** The Feed's page grows from 10.4 to 12.8 KB compressed, for the links of 24 photographs. Opening the Feed with a full first page now makes one more small request, for the next page.

## Where the time went before, on the phone

The live site on 24 December 2026, before this change. Pixel 9, Chrome, cache off and the photographs on the phone bypassed, 6 loads of the Feed on each network, 10 pictures each. "Middle" is the middle of the 6 loads, and for one picture it is the middle picture of each load.

| Middle of 6 | Wi-Fi | Mobile data |
|---|---|---|
| First byte | 470 ms | 600 ms |
| First paint | 806 ms | 980 ms |
| First photograph here | 1,053 ms | 1,267 ms |
| Last of the 10 photographs here | 1,615 ms | 1,766 ms |
| One picture, on the server | 375 ms | 373 ms |
| of which asking the database | 124 ms | 119 ms |
| of which reading from storage | 247 ms | 247 ms |

Nearly all of a picture's time on the server is the two steps this change can leave out: a good link leaves out the first, a copy at the edge the second.

## On the phone: after

**Compare with the table above, not with the older baseline.** [That one](feed-first-response-results.md), from 23 December, also on this phone on mobile data, was 919 ms, 1,714 ms and 2,222 ms. One day later, with nothing of this change live, the same phone was already 955 ms faster to its first photograph. Most of that is probably the mobile network, though other changes went live in between. None of it is this change.

The live site later on 24 December 2026, after the deploy, on the same Pixel 9 in the same way, on mobile data, 10 pictures each time:

| Mobile data, middle of 6 | Before | After |
|---|---|---|
| First byte | 600 ms | 664 ms |
| First paint | 980 ms | 976 ms |
| First photograph here | 1,267 ms | 953 ms |
| Last of the 10 photographs here | 1,766 ms | 1,369 ms |
| One picture, on the server | 373 ms | 4 ms |
| One picture, asked for until its first byte | 638 ms | 266 ms |

The first byte and first paint were not meant to change, and did not beyond the usual spread. From the first byte to the first photograph took 667 ms before and 289 ms after.

**Each part on its own.** The first of the 6 loads found the edge empty, so it shows the links alone. The other 5 show both.

| One picture, on the server | Database | Storage | Edge | Whole |
|---|---|---|---|---|
| Before | 119 ms | 247 ms | none | 373 ms |
| Links alone (first load) | not asked | 243 ms | 4 ms, empty | 247 ms |
| Links and the edge (next 5 loads) | not asked | not asked | 4 ms | 4 ms |

All 60 pictures came by a good link, with no database call. In the first load none came from the edge, and in the other five all 50 did. Neither part does it alone: with the edge but no links, each picture would still wait about 120 ms for the database.

**What this does not show.**

- It is one phone, on one network, on one day. The iPhone was not timed.
- The same member loaded the Feed 6 times, so 5 loads of 6 found the edge full. In real use the first member to see a photograph in a data centre, or the first after a day, gets the 247 ms and not the 4 ms.
- The live Feed has 10 photographs, fewer than one page of 24, so reading ahead had nothing to read. It is proved in the browser tests only.

To measure it again, with the phone on mobile data:

1. Connect the phone by USB, with USB debugging on, and open `https://ajinkyans.com/archive` in Chrome on the phone, signed in.
2. In Chrome on the computer, open `chrome://inspect/#devices` and choose **inspect** under that page.
3. In the **Network** tab, tick **Disable cache**. In the **Application** tab, under **Service workers**, tick **Bypass for network**. Without the second tick the photographs come from the phone itself, which the baseline did not have, and the numbers mean nothing.
4. Reload the page, wait for the photographs, paste this into the **Console** and note the answer. Do it 6 times. The first load fills the edge, so `fromTheEdge` should be low once and then close to `pictures`.

```js
(() => {
  const page = performance.getEntriesByType("navigation")[0];
  const pictures = performance.getEntriesByType("resource").filter(({ name }) => /\/photos\/[^/]+\/image\//.test(name));
  const ms = Math.round;
  const middle = (all) => ms(all.sort((a, b) => a - b)[Math.floor(all.length / 2)]);
  const step = (each, name) => each.serverTiming.find((one) => one.name === name);
  return {
    firstByte: ms(page.responseStart),
    firstPaint: ms(performance.getEntriesByName("first-contentful-paint")[0].startTime),
    firstPhotographHere: ms(Math.min(...pictures.map((each) => each.responseEnd))),
    pictures: pictures.length,
    fromTheEdge: pictures.filter((each) => step(each, "edge-read") && !step(each, "r2-read")).length,
    withoutTheDatabase: pictures.filter((each) => step(each, "total") && !step(each, "db-photos")).length,
    serverPerPicture: middle(pictures.map((each) => step(each, "total")?.duration ?? 0)),
    waitPerPicture: middle(pictures.map((each) => each.responseStart - each.requestStart)),
  };
})();
```

It reads only times and names of steps. It does not read or show the sign-in or a link.

`withoutTheDatabase` should equal `pictures`. If it is 0, the links are not being made: check that `PHOTO_LINK_SECRET` was sent with the deploy.

**How to judge it.** The mobile network varies a great deal from day to day, so `serverPerPicture` is the surest sign: it leaves the phone's network out. It was 373 ms before and 4 ms after. Then compare the middle of 6 loads.

## A shorter life for the links, 30 December 2026

The links ran for 10 to 15 minutes when the numbers above were taken. They are shorter now, so that a removed photograph stops being sent sooner. Measured on this computer before the change: the real build on the made-up database, each look-up of a photograph made to take 120 ms as on the live site, the middle of 12 loads of the Feed.

| | Longer links | Shorter links | Links that have run out |
|---|---|---|---|
| First picture here | 57 ms | 58 ms | 181 ms |
| Tenth picture here | 86 ms | 84 ms | 336 ms |
| Database look-ups in 13 loads | 0 | 0 | 390 |
| Pictures of 24 not there as they scrolled into view | 0 | 0 | 0 |

Opening the Feed is as fast as before. Somebody who stays on one screen past the life of its links has each further picture looked up in the database, and the browser fetches those early enough that none came late. Not measured on a phone.
