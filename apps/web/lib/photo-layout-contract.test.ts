import { photoLayoutContract } from "../screen-test/photo-layout-contract.ts";
import { PHOTO_LAYOUT_COOKIE, cookieLayoutStore, readLayoutCookie } from "./photo-layout-cookie.ts";

/** A browser's cookies: a page writes one at a time with its instructions, and reads them all as one line. */
function cookies() {
  const kept = new Map<string, string>([["another", "one"]]);
  return {
    location: { protocol: "https:" },
    get cookie() {
      return [...kept].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(line: string) {
      const [pair = "", ...how] = line.split("; ");
      const at = pair.indexOf("=");
      if (how.includes("max-age=0")) kept.delete(pair.slice(0, at));
      else kept.set(pair.slice(0, at), pair.slice(at + 1));
    },
    kept,
  };
}

photoLayoutContract("the website's cookie, read by the page", () => {
  const page = cookies();
  return { start: () => cookieLayoutStore(page), spoil: (text) => void page.kept.set(PHOTO_LAYOUT_COOKIE, text) };
});

// The page writes the choice and the server reads it with the next request, before anything is drawn.
photoLayoutContract("the website's cookie, read by the server", () => {
  const page = cookies();
  return {
    start: () => ({ write: cookieLayoutStore(page).write, read: async () => readLayoutCookie((name) => page.kept.get(name)) }),
    spoil: (text) => void page.kept.set(PHOTO_LAYOUT_COOKIE, text),
  };
});
