"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { schoolNumberSchema } from "@ajinkyans/core";
import { useCaptains } from "@ajinkyans/core/client";
import { useSupabase } from "./providers";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function AdminPanel() {
  const client = useSupabase();
  const router = useRouter();
  const captains = useCaptains(client);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const schoolNumber = schoolNumberSchema.safeParse(String(form.get("schoolNumber") ?? ""));
    const year = Number(form.get("year"));
    if (!schoolNumber.success || !Number.isInteger(year)) {
      toast.error("Enter a school number and a pass-out year");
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
        toast.error("No vouched profile has that school number");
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
        toast.error(payload.error ?? "Could not appoint a captain");
        return;
      }
      toast.success(`Batch ${year} captain appointed`);
      event.currentTarget.reset();
      await captains.refetch();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      <form className="grid max-w-md gap-3" onSubmit={onSubmit}>
        <label className="grid gap-1 text-sm">
          School number
          <Input name="schoolNumber" inputMode="numeric" required />
        </label>
        <label className="grid gap-1 text-sm">
          Pass-out year
          <Input name="year" inputMode="numeric" required />
        </label>
        <Button disabled={busy} type="submit">
          Appoint captain
        </Button>
      </form>
      <ul className="grid gap-2 text-sm">
        {(captains.data ?? []).map((captain) => (
          <li key={captain.passout_year}>
            Batch {captain.passout_year}: profile {captain.profile_id}
          </li>
        ))}
      </ul>
    </div>
  );
}
