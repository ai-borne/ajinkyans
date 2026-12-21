"use client";

import { useEffect, useRef } from "react";
import { copy } from "@/content/copy";
import type { DELETE_ACCOUNT_ACTION } from "@/lib/account-delete-request";
import type { TurnstileWidget } from "@/view-models/upload-token";

type TurnstileApi = {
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

export function TurnstileField({
  siteKey,
  action,
  onToken,
  onReady,
  execution = "render",
  appearance,
}: {
  siteKey: string;
  action: "login" | "vouch" | "upload" | typeof DELETE_ACCOUNT_ACTION;
  onToken: (token: string) => void;
  onReady?: (widget: TurnstileWidget) => void;
  execution?: "render" | "execute";
  appearance?: "always" | "execute" | "interaction-only";
}) {
  const host = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);

  useEffect(() => {
    if (!siteKey || !host.current) return;
    let cancelled = false;

    const render = () => {
      if (cancelled || !host.current || !window.turnstile) return;
      if (widget.current) window.turnstile.remove(widget.current);
      const turnstile = window.turnstile;
      widget.current = turnstile.render(host.current, {
        sitekey: siteKey,
        action,
        execution,
        ...(appearance ? { appearance } : {}),
        callback: onToken,
        "expired-callback": () => onToken(""),
        "error-callback": () => onToken(""),
      });
      const id = widget.current;
      onReady?.({
        execute: () => turnstile.execute(id),
        reset: () => turnstile.reset(id),
      });
    };

    if (window.turnstile) render();
    else {
      const existing = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
      if (existing) existing.addEventListener("load", render, { once: true });
      else {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.dataset.turnstile = "true";
        script.onload = render;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
    };
  }, [action, appearance, execution, onReady, onToken, siteKey]);

  if (!siteKey) {
    return <p className="text-base text-error">{copy.turnstile.missing}</p>;
  }
  return <div ref={host} />;
}
