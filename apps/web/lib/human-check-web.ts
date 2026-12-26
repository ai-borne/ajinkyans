import { loadBotCheck, type TurnstileApi } from "./bot-check";
import type { HumanCheck } from "./human-check";

/** The website's version: Cloudflare's Turnstile. */
export const webHumanCheck = (load: () => Promise<TurnstileApi> = loadBotCheck): HumanCheck => ({
  async load() {
    const turnstile = await load();
    return {
      draw(place, { siteKey, action, onToken, execution = "render", appearance }) {
        const id = turnstile.render(place, {
          sitekey: siteKey,
          action,
          execution,
          ...(appearance ? { appearance } : {}),
          callback: onToken,
          "expired-callback": () => onToken(""),
          "error-callback": () => onToken(""),
        });
        return { execute: () => turnstile.execute(id), reset: () => turnstile.reset(id), remove: () => turnstile.remove(id) };
      },
    };
  },
});
