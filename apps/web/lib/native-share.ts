/**
 * The one way the app hands a link to the phone or the computer. The web version is here; Phase 17 adds the Capacitor
 * version behind the same NativeShare shape, so nothing that shares has to change.
 */

/** What happened: sent through the system share sheet, copied, closed by the member, copying refused, or not a link we share. */
export type ShareResult = "shared" | "copied" | "cancelled" | "blocked" | "refused";
export type CopyResult = Extract<ShareResult, "copied" | "blocked" | "refused">;

export type ShareItem = { title: string; url: string };

/** Sending a photograph itself: sent through the share sheet, closed by the member, saved instead, or not sent at all. */
export type PhotoShareResult = "shared" | "cancelled" | "saved" | "refused";
// The photograph's file, one short line, and the Join link to this site (never an address into the archive).
export type PhotoItem = { file: File; text: string; joinUrl: string };

export type NativeShare = {
  share: (item: ShareItem) => Promise<ShareResult>;
  copy: (url: string) => Promise<CopyResult>;
  sharePhoto: (item: PhotoItem) => Promise<PhotoShareResult>;
};

/** What the web version needs from the browser, handed in so it can be tested without one. */
export type ShareEnvironment = {
  origin: string;
  // True on a touch-first device (a phone or a tablet), where the system share sheet is what people expect.
  prefersSystemSheet: boolean;
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  writeText?: (text: string) => Promise<void>;
  // Saves a file to the device, where the browser cannot share files.
  save?: (file: File) => void;
};

/** A phone or a tablet: its main pointer is a finger. A computer with a mouse copies instead. */
export const SYSTEM_SHARE_QUERY = "(pointer: coarse)";

/**
 * The link exactly as it will be shared, or null when it is not one we share: only an https: address, or one on the
 * site's own origin (plain http while it runs on this computer), and never one carrying a name or password.
 */
export function shareableUrl(raw: string, origin: string): string | null {
  try {
    const url = new URL(raw);
    const site = new URL(origin);
    if (url.username || url.password) return null;
    const own = url.origin === site.origin && (site.protocol === "https:" || site.protocol === "http:");
    return url.protocol === "https:" || own ? url.href : null;
  } catch {
    return null;
  }
}

function errorName(error: unknown): string {
  return error instanceof Error || error instanceof DOMException ? error.name : "";
}

export function webShare(env: ShareEnvironment): NativeShare {
  async function copyChecked(url: string): Promise<CopyResult> {
    if (!env.writeText) return "blocked";
    try {
      await env.writeText(url);
      return "copied";
    } catch {
      return "blocked";
    }
  }

  return {
    async copy(raw) {
      const url = shareableUrl(raw, env.origin);
      return url ? copyChecked(url) : "refused";
    },
    async share(item) {
      const url = shareableUrl(item.url, env.origin);
      if (!url) return "refused";
      const data: ShareData = { title: item.title, url };
      const sheet = env.prefersSystemSheet && env.share && (env.canShare?.(data) ?? true) ? env.share : null;
      if (sheet) {
        try {
          await sheet(data);
          return "shared";
        } catch (error) {
          // Closing the share sheet is the member's choice, not a failure. Anything else falls back to copying.
          if (errorName(error) === "AbortError") return "cancelled";
        }
      }
      return copyChecked(url);
    },
    async sharePhoto(item) {
      const joinUrl = shareableUrl(item.joinUrl, env.origin);
      if (!joinUrl) return "refused";
      const data: ShareData = { files: [item.file], text: `${item.text}\n${joinUrl}` };
      // Only where the browser says it can share this file; there is no address in it, so nothing else is passed on.
      if (env.share && env.canShare?.(data) === true) {
        try {
          await env.share(data);
          return "shared";
        } catch (error) {
          if (errorName(error) === "AbortError") return "cancelled";
        }
      }
      if (!env.save) return "refused";
      env.save(item.file);
      return "saved";
    },
  };
}

type BrowserNavigator = {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  clipboard?: { writeText: (text: string) => Promise<void> };
};

type SaveLink = { href: string; download: string; rel: string; click: () => void };

export type BrowserWindow = {
  location: { origin: string };
  navigator: BrowserNavigator;
  matchMedia?: (query: string) => { matches: boolean };
  document?: { createElement: (tag: "a") => SaveLink };
  url?: { createObjectURL: (file: File) => string; revokeObjectURL: (address: string) => void };
};

/** Saves a file through a temporary link named for it; the file's address is let go once the save has begun. */
function saveThrough(document: NonNullable<BrowserWindow["document"]>, url: NonNullable<BrowserWindow["url"]>) {
  return (file: File) => {
    const address = url.createObjectURL(file);
    const link = document.createElement("a");
    link.href = address;
    link.download = file.name;
    link.rel = "noopener";
    link.click();
    setTimeout(() => url.revokeObjectURL(address), 0);
  };
}

/** The running browser's share sheet and clipboard, each called on its own object as the browser requires. */
export function browserShareEnvironment(win: BrowserWindow): ShareEnvironment {
  const { navigator } = win;
  const clipboard = navigator.clipboard;
  return {
    origin: win.location.origin,
    prefersSystemSheet: win.matchMedia?.(SYSTEM_SHARE_QUERY).matches ?? false,
    share: navigator.share ? (data) => navigator.share!(data) : undefined,
    canShare: navigator.canShare ? (data) => navigator.canShare!(data) : undefined,
    writeText: clipboard ? (text) => clipboard.writeText(text) : undefined,
    save: win.document && win.url ? saveThrough(win.document, win.url) : undefined,
  };
}

/** The web version, for the browser it runs in. */
export function browserShare(): NativeShare {
  return webShare(
    browserShareEnvironment({
      location: window.location,
      navigator: window.navigator,
      matchMedia: window.matchMedia ? (query) => window.matchMedia(query) : undefined,
      document,
      url: URL,
    }),
  );
}
