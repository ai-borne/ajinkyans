"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSupabase } from "./providers";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function DeletePhotoButton({ photoId }: { photoId: string }) {
  const client = useSupabase();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      const { data } = await client.auth.getSession();
      const response = await fetch(`/api/v1/photos/${photoId}/delete`, {
        method: "POST",
        headers: data.session ? { authorization: `Bearer ${data.session.access_token}` } : undefined,
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? "Could not remove the photograph");
        return;
      }
      toast.success("Photograph removed");
      router.push("/archive");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button disabled={busy} variant="outline" onClick={() => void remove()} type="button">
      Remove photograph
    </Button>
  );
}

export function TagForm({ photoId }: { photoId: string }) {
  const client = useSupabase();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const schoolNumbers = String(new FormData(event.currentTarget).get("schoolNumbers") ?? "");
    setBusy(true);
    try {
      const { data } = await client.auth.getSession();
      const response = await fetch(`/api/v1/photos/${photoId}/tags`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(data.session ? { authorization: `Bearer ${data.session.access_token}` } : {}),
        },
        body: JSON.stringify({ schoolNumbers }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? "Could not tag");
        return;
      }
      toast.success("Tags saved");
      event.currentTarget.reset();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={onSubmit}>
      <label className="grid gap-1 text-sm">
        Tag school numbers
        <Input name="schoolNumbers" placeholder="1204, 1188" />
      </label>
      <Button disabled={busy} type="submit">
        Tag
      </Button>
    </form>
  );
}
