"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { schoolNumberSchema } from "@ajinkyans/core";
import { usePendingProfiles } from "@ajinkyans/core/client";
import { useSupabase } from "./providers";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";

export function DirectoryList({ siteKey }: { siteKey: string }) {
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
      const response = await fetch("/api/v1/vouches", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(data.session ? { authorization: `Bearer ${data.session.access_token}` } : {}),
        },
        body: JSON.stringify({ subjectId, turnstileToken: token }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(payload.error ?? "Vouch failed");
        return;
      }
      toast.success(`You confirmed School No. ${schoolNumber}`);
      setToken("");
      router.refresh();
      await query.refetch();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-4">
      <label className="grid max-w-xs gap-1 text-sm">
        School number
        <Input value={search} inputMode="numeric" onChange={(event) => setSearch(event.target.value)} />
      </label>
      <TurnstileField siteKey={siteKey} action="vouch" onToken={onToken} />
      {query.isLoading ? <p>Loading…</p> : null}
      {(query.data ?? []).length === 0 && !query.isLoading ? <p>No one is waiting on a vouch.</p> : null}
      <ul className="grid gap-3">
        {(query.data ?? []).map((profile) => (
          <li key={profile.id}>
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{profile.username}</p>
                <p className="text-sm text-ink-900/70">
                  School No. {profile.school_number} · {profile.joining_year}–{profile.passout_year}
                </p>
              </div>
              <Button
                disabled={!token || busyId === profile.id}
                onClick={() => void vouch(profile.id, profile.school_number)}
                type="button"
              >
                I know School No. {profile.school_number}
              </Button>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
