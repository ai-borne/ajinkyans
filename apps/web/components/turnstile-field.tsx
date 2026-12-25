"use client";

import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/public-copy";
import type { DELETE_ACCOUNT_ACTION } from "@/lib/account-delete-request";
import { afterPaint } from "@/lib/after-paint";
import { type TurnstileApi, loadBotCheck } from "@/lib/bot-check";
import type { TurnstileWidget } from "@/view-models/upload-token";
import { useOffline } from "@/view-models/use-offline";

export function TurnstileField({
  siteKey,
  action,
  onToken,
  onReady,
  execution = "render",
  appearance,
  wanted = false,
}: {
  siteKey: string;
  action: "login" | "vouch" | "upload" | typeof DELETE_ACCOUNT_ACTION;
  onToken: (token: string) => void;
  onReady?: (widget: TurnstileWidget) => void;
  execution?: "render" | "execute";
  appearance?: "always" | "execute" | "interaction-only";
  // Somebody is waiting for it now, so it is loaded at once rather than after the page has painted.
  wanted?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [turnstile, setTurnstile] = useState<TurnstileApi | null>(null);
  const offline = useOffline();

  // Asked for again when the line comes back: without one it cannot have arrived.
  useEffect(() => {
    if (!siteKey || turnstile) return;
    let left = false;
    const load = () => {
      loadBotCheck().then(
        (api) => !left && setTurnstile(api),
        // The same empty answer as a check that failed, so whoever is waiting is told.
        () => !left && onToken(""),
      );
    };
    const cancel = wanted ? load() : afterPaint(load);
    return () => {
      left = true;
      cancel?.();
    };
  }, [offline, onToken, siteKey, turnstile, wanted]);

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
    });
    onReady?.({ execute: () => turnstile.execute(id), reset: () => turnstile.reset(id) });
    return () => turnstile.remove(id);
  }, [action, appearance, execution, onReady, onToken, siteKey, turnstile]);

  if (!siteKey) {
    return <p className="text-base text-error">{copy.turnstile.missing}</p>;
  }
  return <div ref={host} />;
}
