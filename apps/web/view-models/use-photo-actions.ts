"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { useSupabase } from "@/components/providers";

async function bearer(client: ReturnType<typeof useSupabase>) {
  const { data } = await client.auth.getSession();
  return data.session ? { authorization: `Bearer ${data.session.access_token}` } : undefined;
}

export function useDeletePhoto(photoId: string) {
  const client = useSupabase();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/photos/${photoId}/delete`, {
        method: "POST",
        headers: await bearer(client),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? copy.photo.removeFailed);
        return;
      }
      toast.success(copy.photo.removed);
      router.push("/archive");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return { busy, remove };
}

export function useTagPhoto(photoId: string) {
  const client = useSupabase();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const schoolNumbers = String(new FormData(form).get("schoolNumbers") ?? "");
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/photos/${photoId}/tags`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(await bearer(client)) },
        body: JSON.stringify({ schoolNumbers }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? copy.photo.tagFailed);
        return;
      }
      toast.success(copy.photo.tagSaved);
      form.reset();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return { busy, onSubmit };
}
