"use client";

import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/public-copy";
import type { DELETE_ACCOUNT_ACTION } from "@/lib/account-delete-request";
import { afterPaint } from "@/lib/after-paint";
import { BOT_CHECK_RETRY_MS, type TurnstileApi, loadBotCheck } from "@/lib/bot-check";
import { deviceTimers } from "@/lib/timers";
import type { TurnstileWidget } from "@/view-models/upload-token";
import { useOffline } from "@/view-models/use-offline";

export function TurnstileField({
  siteKey,
  action,
  onToken,
  onReady,
  onAsking,
  execution = "render",
  appearance,
  wanted = false,
  keepTrying = false,
}: {
  siteKey: string;
  action: "login" | "vouch" | "upload" | typeof DELETE_ACCOUNT_ACTION;
  onToken: (token: string) => void;
  onReady?: (widget: TurnstileWidget) => void;
  // Cloudflare is about to show something for the visitor to do.
  onAsking?: () => void;
  execution?: "render" | "execute";
  appearance?: "always" | "execute" | "interaction-only";
  // Somebody is waiting for it now, so it is loaded at once rather than after the page has painted.
  wanted?: boolean;
  // Nobody may be there to press a button for it again, so if it does not load it is asked for again by itself.
  keepTrying?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [turnstile, setTurnstile] = useState<TurnstileApi | null>(null);
  const offline = useOffline();

  // Asked for again when the line comes back: without one it cannot have arrived.
  useEffect(() => {
    if (!siteKey || turnstile) return;
    let left = false;
    let cancel: (() => void) | undefined;
    const load = () => {
      loadBotCheck().then(
        (api) => !left && setTurnstile(api),
        () => {
          if (left) return;
          // The same empty answer as a check that failed, so whoever is waiting is told.
          onToken("");
          if (keepTrying) cancel = deviceTimers().after(BOT_CHECK_RETRY_MS, load);
        },
      );
    };
    if (wanted) load();
    else cancel = afterPaint(load);
    return () => {
      left = true;
      cancel?.();
    };
  }, [keepTrying, offline, onToken, siteKey, turnstile, wanted]);

  useEffect(() => {
    if (!turnstile || !host.current) return;
    const id = turnstile.render(host.current, {
      sitekey: siteKey,
      action,
      execution,
      ...(appearance ? { appearance } : {}),
      callback: onToken,
      "expired-callback": () => onToken(""),
      "error-callback": () => onToken(""),
      ...(onAsking ? { "before-interactive-callback": onAsking } : {}),
    });
    onReady?.({ execute: () => turnstile.execute(id), reset: () => turnstile.reset(id) });
    return () => turnstile.remove(id);
  }, [action, appearance, execution, onAsking, onReady, onToken, siteKey, turnstile]);

  if (!siteKey) {
    return <p className="text-base text-error">{copy.turnstile.missing}</p>;
  }
  return <div ref={host} />;
}
