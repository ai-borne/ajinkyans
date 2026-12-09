"use client";

import { useState } from "react";
import { copy } from "@/content/copy";

export function useFamilyLink() {
  const [url, setUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(path: string, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const body = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !body.url) {
        setMessage(body.error ?? copy.glance.failed);
        return;
      }
      setUrl(body.url);
      let wrote = false;
      try {
        await navigator.clipboard.writeText(body.url);
        wrote = true;
      } catch {
        wrote = false;
      }
      setMessage(wrote ? success : copy.glance.ready);
    } catch {
      setMessage(copy.glance.failed);
    } finally {
      setBusy(false);
    }
  }

  return {
    url,
    message,
    busy,
    copy: () => submit("/api/v1/glance", copy.glance.copied),
    rotate: () => submit("/api/v1/glance/rotate", copy.glance.replaced),
  };
}
