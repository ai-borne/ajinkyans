import { devices } from "@playwright/test";

// Where the member screens are tested: Chromium (Android, most laptops) and WebKit (Safari's engine: every iPhone and
// iPad), at a small phone, a large phone, a tablet upright and on its side, and a laptop.
const SIZES = [
  { width: 360, height: 800, touch: true },
  { width: 390, height: 844, touch: true },
  { width: 820, height: 1180, touch: true },
  { width: 1180, height: 820, touch: true },
  { width: 1366, height: 768, touch: false },
] as const;

const ENGINES = { chromium: devices["Desktop Chrome"]!, webkit: devices["Desktop Safari"]! } as const;

export const MEMBER_SPECS = /member-.*\.spec\.ts/;

export function memberProjects(baseURL: string) {
  return Object.entries(ENGINES).flatMap(([engine, device]) =>
    SIZES.map(({ width, height, touch }) => ({
      name: `member-${engine}-${width}`,
      testMatch: MEMBER_SPECS,
      use: { ...device, baseURL, viewport: { width, height }, isMobile: touch, hasTouch: touch },
    })),
  );
}
