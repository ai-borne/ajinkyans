// Every text and control colour pair the app draws, named by role. The contrast tests check each pair in the light
// theme and in the dark theme (content/theme-contrast.test.ts). Raw values live in app/globals.css and nowhere else.

export type Pair = readonly [foreground: string, background: string];

export const TEXT = 4.5;
export const NON_TEXT = 3;

// Text colour on the background it is drawn over. Raw values live in globals.css only.
export const textPairs: Pair[] = [
  ["text", "surface"],
  ["text", "surface-raised"],
  ["text", "surface-sunken"],
  ["text-muted", "surface"],
  ["text-muted", "surface-raised"],
  ["text-muted", "surface-sunken"],
  ["heading", "surface"],
  ["heading", "surface-raised"],
  ["heading", "surface-sunken"],
  ["accent", "surface"],
  ["accent", "surface-raised"],
  ["accent", "surface-sunken"],
  ["error", "surface"],
  ["error", "surface-raised"],
  ["error", "surface-sunken"],
  ["action", "surface"],
  ["action", "surface-raised"],
  // View and Tell your batch in the message about an upload, with the mouse on them.
  ["action", "surface-sunken"],
  ["action-hover", "surface"],
  ["on-action", "action"],
  ["on-action", "action-hover"],
  ["brass", "surface"],
  ["brass", "surface-raised"],
  ["brass", "surface-sunken"],
  ["on-viewer", "viewer"],
  ["on-viewer-muted", "viewer"],
  ["on-viewer", "viewer-raised"],
  ["on-viewer-muted", "viewer-raised"],
  ["on-viewer", "viewer-hover"],
  // A failed photograph's message, drawn on the page and on its raised card.
  ["progress-failed", "surface"],
  ["progress-failed", "surface-raised"],
  // The app shell: a sheet's words, the bell's count, the Add button's icon, and the avatar's letters on its tone.
  ["text", "sheet"],
  ["text-muted", "sheet"],
  ["heading", "sheet"],
  ["action", "sheet"],
  // The delete-account sheet's warning and what went wrong.
  ["error", "sheet"],
  // The link from a photograph's details sheet to its own page.
  ["accent", "sheet"],
  ["on-badge", "badge"],
  ["on-fab", "fab"],
  // The sign-in buttons.
  ["on-apple", "apple"],
  ["on-google", "google"],
  ["text", "placeholder-1"],
  ["text", "placeholder-2"],
  ["text", "placeholder-3"],
  ["text", "placeholder-4"],
  ["text", "placeholder-5"],
];

// Borders, focus rings and the edges of controls need 3 to 1 against what they sit on.
export const nonTextPairs: Pair[] = [
  ["border", "surface"],
  ["border", "surface-raised"],
  ["border", "surface-sunken"],
  ["focus", "surface"],
  ["focus", "surface-raised"],
  ["focus", "surface-sunken"],
  ["viewer-focus", "viewer"],
  ["viewer-focus", "viewer-raised"],
  ["viewer-border", "viewer"],
  ["viewer-disabled", "viewer-raised"],
  ["action", "surface"],
  ["disabled-text", "disabled-surface"],
  // The upload progress bar: its fill against its track and the page, and a failed photograph's outline.
  ["progress-fill", "progress-track"],
  ["progress-fill", "surface"],
  ["progress-failed", "surface"],
  // The Add button's edge against the page, and a sheet's border and focus ring.
  ["fab", "surface"],
  ["border", "sheet"],
  ["focus", "sheet"],
  // The liked heart: on the Like button (raised, sunken when hovered) on the page, and on the viewer's own buttons.
  ["liked", "surface"],
  ["liked", "surface-raised"],
  ["liked", "surface-sunken"],
  ["viewer-liked", "viewer"],
  ["viewer-liked", "viewer-raised"],
  ["viewer-liked", "viewer-hover"],
  // The sign-in buttons' edges on the page.
  ["apple", "surface"],
  ["google-edge", "surface"],
  // The flag on the home page's drawing, against its sky.
  ["flag", "surface"],
];
