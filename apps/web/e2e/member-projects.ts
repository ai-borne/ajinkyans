import { devices } from "@playwright/test";

// Where the member screens are tested: Chromium (Android, most laptops) and WebKit (Safari's engine: every iPhone and
// iPad), at a small phone, a large phone, a tablet upright and on its side, and a laptop.
const SIZES = [
  { width: 360, height: 800, touch: true },
  { width: 390, height: 844, touch: true, typical: true },
  { width: 820, height: 1180, touch: true },
  { width: 1180, height: 820, touch: true },
  { width: 1366, height: 768, touch: false, typical: true },
];

// These hang on the browser, and on whether the tabs are in the bottom bar or the header, not on the exact size: how soon a tap
// answers, what is kept on the device and sent from there, how pictures and pages are fetched, what a form keeps once it is sent, and
// what the server answers. Anything that looks at the screen, measures it, scrolls it or checks its accessibility belongs in a file
// that runs at all ten. lib/e2e-env.test.ts names these files too, so that none is added unseen.
const TYPICAL_SIZES_ONLY =
  /member-(add-rules|device-photos|first-response|first-tap|heic|home|policy|resume|settings-rules|shared-phone|sign-ins|signed-links|tags|upload)\.spec\.ts/;

const ENGINES = { chromium: devices["Desktop Chrome"]!, webkit: devices["Desktop Safari"]! } as const;

export const MEMBER_SPECS = /member-.*\.spec\.ts/;

export function memberProjects(baseURL: string) {
  return Object.entries(ENGINES).flatMap(([engine, device]) =>
    SIZES.map(({ width, height, touch, typical }) => ({
      name: `member-${engine}-${width}`,
      testMatch: MEMBER_SPECS,
      testIgnore: typical ? [] : TYPICAL_SIZES_ONLY,
      use: { ...device, baseURL, viewport: { width, height }, isMobile: touch, hasTouch: touch },
    })),
  );
}
