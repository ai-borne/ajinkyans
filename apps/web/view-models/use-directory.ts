"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { schoolNumberSchema } from "@ajinkyans/core";
import { usePendingProfiles } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { memberFetch } from "@/lib/member-fetch";
import { useSupabase } from "@/components/providers";

export function useDirectory() {
  const client = useSupabase();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [token, setToken] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const onToken = useCallback((value: string) => setToken(value), []);
  const parsed = schoolNumberSchema.safeParse(search);
  const query = usePendingProfiles(client, parsed.success ? parsed.data : null);

  async function vouch(subjectId: string, schoolNumber: string) {
    setBusyId(subjectId);
    try {
      const { data } = await client.auth.getSession();
      const response = await memberFetch("/api/v1/vouches", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(data.session ? { authorization: `Bearer ${data.session.access_token}` } : {}),
        },
        body: JSON.stringify({ subjectId, turnstileToken: token }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? copy.directory.failed);
        return;
      }
      toast.success(copy.directory.confirmed(schoolNumber));
      setToken("");
      router.refresh();
      await query.refetch();
    } finally {
      setBusyId(null);
    }
  }

  return {
    search,
    setSearch,
    token,
    onToken,
    busyId,
    loading: query.isLoading,
    profiles: query.data ?? [],
    vouch,
  };
}
