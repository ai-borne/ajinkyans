import { configureAxe } from "vitest-axe";

// jsdom has no layout engine or canvas, so axe cannot measure colour contrast
// here and would only log noise. Contrast is guarded by the colour tokens in
// globals.css and by a real-browser check, not by screen tests.
export const axe = configureAxe({ rules: { "color-contrast": { enabled: false } } });
