"use client";

import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/public-copy";
import { afterPaint } from "@/lib/after-paint";
import { deviceHumanCheck, type HumanCheckOptions, type HumanCheckWidget } from "@/lib/human-check";
import { useOffline } from "@/view-models/use-offline";

type Ready = Awaited<ReturnType<ReturnType<typeof deviceHumanCheck>["load"]>>;

export function TurnstileField({
  siteKey,
  action,
  onToken,
  onReady,
  execution = "render",
  appearance,
  wanted = false,
}: HumanCheckOptions & {
  onReady?: (widget: HumanCheckWidget) => void;
  // Somebody is waiting for it now, so it is loaded at once rather than after the page has painted.
  wanted?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [check, setCheck] = useState<Ready | null>(null);
  const offline = useOffline();

  // Asked for again when the line comes back: without one it cannot have arrived.
  useEffect(() => {
    if (!siteKey || check) return;
    let left = false;
    const load = () => {
      deviceHumanCheck()
        .load()
        .then(
          (ready) => !left && setCheck(ready),
          // The same empty answer as a check that failed, so whoever is waiting is told.
          () => !left && onToken(""),
        );
    };
    const cancel = wanted ? load() : afterPaint(load);
    return () => {
      left = true;
      cancel?.();
    };
  }, [check, offline, onToken, siteKey, wanted]);

  useEffect(() => {
    if (!check || !host.current) return;
    const { remove, ...widget } = check.draw(host.current, { siteKey, action, onToken, execution, appearance });
    onReady?.(widget);
    return remove;
  }, [action, appearance, check, execution, onReady, onToken, siteKey]);

  if (!siteKey) {
    return <p className="text-base text-error">{copy.turnstile.missing}</p>;
  }
  return <div ref={host} />;
}
