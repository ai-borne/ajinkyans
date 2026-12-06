"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { schoolNumberSchema } from "@ajinkyans/core";
import { useCaptains } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { useSupabase } from "@/components/providers";

export function useAdmin() {
  const client = useSupabase();
  const router = useRouter();
  const captains = useCaptains(client);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const schoolNumber = schoolNumberSchema.safeParse(String(data.get("schoolNumber") ?? ""));
    const year = Number(data.get("year"));
    if (!schoolNumber.success || !Number.isInteger(year)) {
      toast.error(copy.admin.invalid);
      return;
    }
    setBusy(true);
    try {
      const { data: profile, error } = await client
        .from("profiles")
        .select("id")
        .eq("school_number", schoolNumber.data)
        .eq("status", "vouched")
        .maybeSingle();
      if (error || !profile) {
        toast.error(copy.admin.missing);
        return;
      }
      const { data: sessionData } = await client.auth.getSession();
      const response = await fetch("/api/v1/captains", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(sessionData.session ? { authorization: `Bearer ${sessionData.session.access_token}` } : {}),
        },
        body: JSON.stringify({ profileId: profile.id, passoutYear: year }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? copy.admin.failed);
        return;
      }
      toast.success(copy.admin.appointed(year));
      form.reset();
      await captains.refetch();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return { busy, onSubmit, captains: captains.data ?? [] };
}
