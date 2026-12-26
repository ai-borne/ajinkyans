# The final proof (results)

The live site on a real phone, against the targets of the speed plan, and what the last checks of accessibility and security changed. Measured on the night of 25 to 26 December 2026, on the version of pull request 101, and again on 26 December once pull request 102 was live.

## The version now live

The same phone on Airtel LTE with Wi-Fi off, at signal level 3 of 4 with a round trip of 300 to 450 ms.

**Going to a tab**, from the tap to its first photograph fully shown. The signal was at the same level before and after, so these can be compared.

| | Before, middle / worst | Now, middle / worst | Runs before / now |
|---|---|---|---|
| Back to a tab already seen, Single | 627 / 1,010 ms | **82 / 89 ms** | 24 / 24 |
| Back to a tab already seen, Grid | 608 / 1,161 ms | **50 / 84 ms** | 24 / 24 |
| Back to a tab already seen, Wi-Fi, Single | 396 / 660 ms | **69 / 91 ms** | 16 / 16 |
| First opening of Batch or Me, Single | 1,612 / 2,185 ms | **846 / 1,030 ms** | 12 / 12 |
| First opening of Batch or Me, Grid | 1,686 / 1,928 ms | **602 / 854 ms** | 12 / 12 |
| First opening of Batch or Me, Wi-Fi, Single | 1,311 / 1,625 ms | **564 / 996 ms** | 8 / 8 |

Every tap back to a tab met the target of 100 ms.

**The first Feed photograph** (Grid, target 1.5 s). The signal was weaker the night before (level 2, a round trip of 400 to 700 ms), so this does not show how much of the gain is the app's and how much is the signal's.

| | The night before, middle / worst | Now, middle / worst | Runs over 1.5 s now | |
|---|---|---|---|---|
| The Feed opened again | 1.23 / 1.53 s | **0.73 / 1.01 s** | 0 of 10 | met |
| New photographs, the app kept | 1.84 / 2.88 s | **0.99 / 1.21 s** | 0 of 10 | met |
| Nothing on the phone, first round | 1.74 / 3.24 s | **1.00 / 1.74 s** | 2 of 10 | the middle met, the worst not |
| Nothing on the phone, second round | 2.22 / 3.48 s | **1.13 / 2.40 s** | 1 of 10 | the middle met, the worst not |

"Nothing on the phone" here and below did not clear the site's stored files, as this page first said. It told Chrome to ignore its cache and the app's service worker. The timings stand. (Corrected on 26 December 2026.)

**Early Hints** (Cloudflare) is on since 26 December 2026. While the server still works on a page, Cloudflare already tells the browser which stylesheet it will need. New visits from a computer to the live site, from the page arriving to something shown, middle times:

| | Without a hint | With one | Visits without / with |
|---|---|---|---|
| Home | 204 ms | **169 ms** | 51 / 29 |
| Sign-in | about 190 ms | **41 ms** | 2 / 49 |

Only 2 sign-in visits came without a hint, so that row's first number is a rough one. The gain is not proven for the Feed on the Pixel.

The rest of this page is the first measurement, and what was changed because of it.

## Speed on the phone

Pixel 9 (Android 17, Chrome 159, the installed app), Airtel mobile data on LTE with Wi-Fi off. The signal was weak: level 2 of 4, and Chrome put one round trip at 400 to 700 ms.

| | Target | Before the plan | Middle | Worst | Runs | |
|---|---|---|---|---|---|---|
| A tab, from the tap to the outline of its screen | 100 ms | 614 to 739 ms | **52 ms** | 73 ms | 24 | met, for the outline only (see below) |
| A photograph seen before, full size | 100 ms | | **72 ms** | 88 ms | 30 | met |
| First Feed photograph, the Feed opened again | 1.5 s | about 1.7 s | **1.23 s** | 1.53 s | 10 | the middle met, the worst not |
| First Feed photograph, new to the phone, the app kept | 1.5 s | about 1.7 s | **1.84 s** | 2.88 s | 10 | **not met** |
| First Feed photograph, nothing on the phone, first round | 1.5 s | about 1.7 s | **1.74 s** | 3.24 s | 10 | **not met** |
| First Feed photograph, nothing on the phone, second round | 1.5 s | about 1.7 s | **2.22 s** | 3.48 s | 10 | **not met** |

- Those Feed rows are the Grid, which is what a new member sees. One photograph at a time ("Single") took 1.28 s opened again (worst 1.43 s, 6 runs) and 2.15 s with nothing on the phone (worst 2.71 s, 6 runs).
- With Settings and the bell counted too, 56 taps had a middle of 59 ms and a worst of 89 ms.
- None of the 30 photographs seen before came from the network.
- On Wi-Fi one first tap on Batch took 324 ms. Five repeats took about 50 ms. A tap made before the outline of that screen has reached the phone still waits for the server.

### Going to a tab: the photographs came long after the outline

The first row counts to the outline of the next screen, not to its photographs, so it hid a wait that members do feel. This is the wait on the Pixel 9, on the version of pull request 101, from the tap to the first photograph fully shown (26 December 2026, Airtel LTE at level 3 of 4 with a round trip of about 400 ms, then Wi-Fi):

| | Middle | Worst | Runs |
|---|---|---|---|
| Back to a tab already seen, mobile data, Single | 627 ms | 1,010 ms | 24 |
| Back to a tab already seen, mobile data, Grid | 608 ms | 1,161 ms | 24 |
| Back to a tab already seen, Wi-Fi, Single | 396 ms | 660 ms | 16 |
| First opening of Batch or Me, mobile data, Single | 1,612 ms | 2,185 ms | 12 |
| First opening of Batch or Me, mobile data, Grid | 1,686 ms | 1,928 ms | 12 |
| First opening of Batch or Me, Wi-Fi, Single | 1,311 ms | 1,625 ms | 8 |

Before it was deployed, the change was timed on a computer: the real build, Chromium at phone size with the processor slowed four times, and 600 ms added to each request for a page or a list.

| First photograph, fully shown | Before | After |
|---|---|---|
| Going back to Feed, Batch or Me | 935 to 941 ms (9 taps) | 22 to 44 ms (16 taps) |
| First opening of Batch | 1,582 ms | 651 to 662 ms (4 taps) |
| First opening of Me | 1,856 ms | 649 to 655 ms (4 taps) |

So a first opening now takes one journey to the server, and going back takes none. What made it slow:

- **The page was asked for again at every tap**, although it holds only who the member is. A tab's page is now kept for 5 minutes (`apps/web/lib/kept-tabs.ts`). Its list is still read again behind what is on show once it is a minute old, saving a change drops the kept pages, and signing out loads a new page.
- **Every photograph faded in over 0.3 seconds**, even one already on the phone. One that is there within 0.1 seconds now shows at once.
- **On a first opening the list was asked for only after the page had come.** The tap itself now asks for it, at the same time as the page (`apps/web/view-models/use-member-tabs.ts`). It is asked for once, as before.
- **Me's small script was asked for only after its page had come.** React then held the finished screen back for another 0.3 seconds. It now comes with the Feed's and Batch's.

The bell's count can be up to 5 minutes old while a member only goes between tabs already seen.

### Why the Feed misses its target

The connection, as far as these numbers show. The same phone and version on Wi-Fi, with nothing kept, showed the first photograph in 0.87 s (worst 1.40 s, 10 runs). It arrived in 809 ms there, against 1,053 ms on 24 December, so nothing suggests that the app became slower. The server's own part was about 171 ms, with single spikes of 493 and 931 ms. A first visit needs several round trips, and at 400 to 700 ms each they use up most of the 1.5 seconds. On a better signal the target may well be met on mobile data too, but that was not measured.

### What was improved because of it

The Feed's pictures were asked for late and at low priority. Now the first six squares of the Grid, or the first photograph in Single, are asked for first. Tried on the same phone, taking turns with the live version, 10 runs each, counted from the page's first byte:

| | Before | After |
|---|---|---|
| First photograph, middle | 850 ms | 867 ms |
| First photograph, worst | 2,873 ms | 1,432 ms |
| Third photograph, middle | 1,360 ms | 1,119 ms |
| Twelfth photograph, middle | 2,334 ms | 1,726 ms |

So the screen fills sooner, and the first photograph does not come sooner. This does not close the gap above. It was tried by changing the live page on its way to the phone.

### How to measure it again

Chrome's own tools, over the cable: `adb forward tcp:9333 localabstract:chrome_devtools_remote`. The first photograph is Chrome's `largest-contentful-paint` time, from the moment the page is asked for. For "Nothing on the phone", tell Chrome to ignore its cache and the app's service worker (this does not clear the site's stored files). Turn Wi-Fi off, note the signal, and take at least 10 runs, because single runs differ by a second.

## Safari and the first thumbnails

The browser tests' copy of WebKit sometimes asks for a thumbnail twice. Safari itself did not: on iOS 27.2 in Apple's simulator, every thumbnail of the first Feed page was asked for once in every round, on the version before and after this change, with a fast connection and a slowed one. So it belongs to the test browser, and there is nothing to fix in the app.

## Messages at the top of the screen

A short message such as "Profile updated" lay over the header, and on a tablet over the Me tab, which could not be pressed until it went. Messages now come just under the header, and under the band that says the phone is offline. Over an open sheet they stay at the top, clear of its title and close button.

## Accessibility

Every screen was read against WCAG 2.1 AA, and the browser tests check every screen in Chromium and WebKit, in light and dark, at five sizes. These were found and fixed:

- the ring that shows where the keyboard is could not be seen on a photograph;
- a zoomed photograph could be moved only by dragging: the arrow keys now move it;
- a screen reader was not told of several errors, of a question that had just opened, or which photograph the viewer had moved to;
- the keyboard's place was lost after a question or a report;
- on a phone, a button reached with a keyboard could be behind the tab bar;
- removing one photograph did not ask first;
- the sign-in page had no title of its own, and an ended family link had no heading, and its words ran too wide on a large screen;
- the profile form did not tell the phone what its boxes are for;
- the picked choice could not be told apart in Windows' high contrast colours.

The browser tests now also cover the report sheet once sent, the question before removing, an ended family link, a sign-in that did not finish, and every screen on a laptop magnified four times.

## Security

Every change since the start of the speed plan was read again. No critical or high problem was found. These were tightened, each with tests:

- when the sign-in service cannot be reached, the app says so and keeps what is on the phone, where before it acted as if the member had signed out;
- signing out always removes the session from the browser, even if the service does not answer;
- the 20 tags a photograph may have are counted over all requests, not for each;
- a request to clear old copies is refused if another site sent it.

## The timing header

Every deploy turned the `Server-Timing` header on. It is a measuring tool that visitors have no use for, so a deploy now sends `SERVER_TIMING=off`. It stays on in development, where the browser tests read it.

## Not proven

- **A real iPhone.** It cannot be measured over the cable from here. Safari was tested in Apple's simulator (the thumbnails) and as WebKit in the browser tests.
- **An iPad and older phones.** Only their screen sizes were tested.
- **Screen readers.** The names, roles and announcements are tested, but nobody has listened to the app with VoiceOver or TalkBack.
- **The first Feed photograph on a weak signal, on the version now live.** It was measured only at level 3 of 4.
- **Early Hints for the Feed on the Pixel.** It was timed only on a computer, for the home and sign-in pages.
- **Clearing a phone when a member signs out**, with two real members on both phones, and **the test with older alumni**: both need people.
