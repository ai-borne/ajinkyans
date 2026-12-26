"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { barAfter, barAt } from "@/lib/bar-scroll";
import { pagePlace, whenScrolled } from "@/lib/page-top";
import { photoPage } from "@/lib/photo-screen";
import { keepTopBarHeight } from "@/lib/top-bar-room";
import { usePhotoLayout } from "./use-photo-layout";

/** Whether the top bar stays as the page is scrolled (over photographs only), and whether it is out of the way just now. */
export function useTopBar() {
  const pathname = usePathname();
  const { layout } = usePhotoLayout();
  const stays = photoPage(pathname) != null;
  const [away, setAway] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => (ref.current ? keepTopBarHeight(ref.current) : undefined), []);

  // Begins again on another screen, and once photographs are laid out another way: that moves the page itself, to keep the member's
  // place, and it is not the member scrolling.
  useEffect(() => {
    if (!stays) return;
    let bar = barAt(pagePlace().top);
    const stop = whenScrolled(() => {
      bar = barAfter(bar, pagePlace(), ref.current?.offsetHeight ?? 0);
      setAway(bar.away);
    });
    return () => {
      stop();
      setAway(false);
    };
  }, [stays, pathname, layout]);

  return { ref, stays, away: stays && away };
}
