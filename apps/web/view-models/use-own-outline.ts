"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

type Options = NonNullable<Parameters<ReturnType<typeof useRouter>["prefetch"]>[1]>;

// The declared type insists on a kind, from a list the app cannot import. With none given the framework fetches what a link
// would: the outline alone, never the page.
const outlineOnly = (onInvalidate: () => void) => ({ onInvalidate }) satisfies Omit<Options, "kind"> as Options;

/**
 * Keeps the outline (loading.tsx) of the screen the member is on, so that coming back to it is as quick as going anywhere
 * else. Each link in the frame fetches the outline of the screen it leads to, but the framework skips a link to the screen
 * already open, and never makes up for it. `places` are the frame's own addresses: nothing else is ever asked for, so no
 * outline is fetched for an address with something private in it.
 * The framework says when it throws the outlines away (after a save, or once they are old). The one for this screen is then
 * asked for as the member leaves, and not before, so a page left open asks the server for nothing.
 */
export function useOwnOutline(places: readonly string[]): void {
  const router = useRouter();
  const pathname = usePathname();
  const here = places.includes(pathname) ? pathname : null;
  const kept = useRef(false);
  useEffect(() => {
    const keep = () => {
      if (here === null || kept.current) return;
      kept.current = true;
      router.prefetch(here, outlineOnly(() => (kept.current = false)));
    };
    keep();
    return keep;
  }, [here, router]);
}
