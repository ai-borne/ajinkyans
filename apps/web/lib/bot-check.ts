/**
 * Cloudflare's bot check (Turnstile) as the browser sees it: where it comes from, what it can do, and the one way its
 * script is loaded. The screens never add the script themselves.
 */
export const BOT_CHECK = "https://challenges.cloudflare.com";
const SCRIPT = `${BOT_CHECK}/turnstile/v0/api.js?render=explicit`;

/** How long until it is asked for again by itself, where that is wanted. */
export const BOT_CHECK_RETRY_MS = 15_000;

export type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      execution?: "render" | "execute";
      appearance?: "always" | "execute" | "interaction-only";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
      "before-interactive-callback"?: () => void;
    },
  ) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** What loading needs from the page, handed in so it can be tested without one. */
export type BotCheckPage = {
  api: () => TurnstileApi | undefined;
  addScript: (src: string, loaded: () => void, failed: () => void) => void;
};

/** One script for everyone who asks. One that does not arrive is forgotten, so the next call asks again. */
export function botCheckLoader(page: BotCheckPage): () => Promise<TurnstileApi> {
  let loading: Promise<TurnstileApi> | null = null;
  return () => {
    loading ??= new Promise<TurnstileApi>((resolve, reject) => {
      const failed = () => {
        loading = null;
        reject(new Error(`${BOT_CHECK} did not load`));
      };
      const settle = () => {
        const api = page.api();
        if (api) resolve(api);
        else failed();
      };
      if (page.api()) settle();
      else page.addScript(SCRIPT, settle, failed);
    });
    return loading;
  };
}

/** The web version, for the page it runs in. */
export const loadBotCheck = botCheckLoader({
  api: () => window.turnstile,
  addScript: (src, loaded, failed) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = loaded;
    script.onerror = () => {
      script.remove();
      failed();
    };
    document.head.appendChild(script);
  },
});
