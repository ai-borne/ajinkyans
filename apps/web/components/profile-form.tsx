"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  JUNIOR_HOUSES,
  SENIOR_HOUSES,
  createProfileInputSchema,
  createProfileUpdateSchema,
  emptyToNull,
  type Profile,
} from "@ajinkyans/core";
import { useSupabase } from "./providers";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function ProfileForm({ mode, profile }: { mode: "create" | "edit"; profile: Profile | null }) {
  const supabase = useSupabase();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const raw = {
      username: String(form.get("username") ?? ""),
      schoolNumber: String(form.get("schoolNumber") ?? profile?.school_number ?? ""),
      joiningYear: Number(form.get("joiningYear")),
      passoutYear: Number(form.get("passoutYear")),
      juniorHouse: emptyToNull(form.get("juniorHouse")),
      seniorHouse: emptyToNull(form.get("seniorHouse")),
      girlsHostel: form.get("girlsHostel") === "on",
      city: emptyToNull(form.get("city")),
      profession: emptyToNull(form.get("profession")),
    };
    setBusy(true);
    setError(null);
    try {
      if (mode === "create") {
        const parsed = createProfileInputSchema().safeParse(raw);
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? "Check the form");
          return;
        }
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError || !userData.user) {
          setError("Sign in again");
          return;
        }
        const { error: insertError } = await supabase.from("profiles").insert({
          id: userData.user.id,
          username: parsed.data.username,
          school_number: parsed.data.schoolNumber,
          joining_year: parsed.data.joiningYear,
          passout_year: parsed.data.passoutYear,
          junior_house: parsed.data.juniorHouse,
          senior_house: parsed.data.seniorHouse,
          girls_hostel: parsed.data.girlsHostel,
          city: parsed.data.city,
          profession: parsed.data.profession,
          status: "pending",
          role: "alumnus",
        });
        if (insertError) {
          setError(insertError.message);
          return;
        }
        const founder = await fetch("/api/v1/auth/founder", { method: "POST" });
        if (!founder.ok && founder.status !== 403) {
          toast.error("Profile saved. Founder promotion did not run.");
        }
        router.push("/enter");
        router.refresh();
        return;
      }

      const parsed = createProfileUpdateSchema().safeParse(raw);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Check the form");
        return;
      }
      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          username: parsed.data.username,
          joining_year: parsed.data.joiningYear,
          passout_year: parsed.data.passoutYear,
          junior_house: parsed.data.juniorHouse,
          senior_house: parsed.data.seniorHouse,
          girls_hostel: parsed.data.girlsHostel,
          city: parsed.data.city,
          profession: parsed.data.profession,
        })
        .eq("id", profile?.id ?? "");
      if (updateError) {
        setError(updateError.message);
        return;
      }
      toast.success("Profile updated");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid max-w-xl gap-4" onSubmit={onSubmit}>
      <label className="grid gap-1 text-sm">
        Username
        <Input name="username" required defaultValue={profile?.username ?? ""} />
      </label>
      <label className="grid gap-1 text-sm">
        School number
        <Input
          name="schoolNumber"
          inputMode="numeric"
          required
          readOnly={mode === "edit"}
          defaultValue={profile?.school_number ?? ""}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          Joining year
          <Input name="joiningYear" inputMode="numeric" required defaultValue={profile?.joining_year ?? ""} />
        </label>
        <label className="grid gap-1 text-sm">
          Pass-out year
          <Input name="passoutYear" inputMode="numeric" required defaultValue={profile?.passout_year ?? ""} />
        </label>
      </div>
      <label className="grid gap-1 text-sm">
        Junior house
        <select name="juniorHouse" defaultValue={profile?.junior_house ?? ""} className="h-10 rounded-md border border-maroon-800/20 bg-white px-3">
          <option value="">None</option>
          {JUNIOR_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Senior house
        <select name="seniorHouse" defaultValue={profile?.senior_house ?? ""} className="h-10 rounded-md border border-maroon-800/20 bg-white px-3">
          <option value="">None</option>
          {SENIOR_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input name="girlsHostel" type="checkbox" defaultChecked={profile?.girls_hostel ?? false} />
        Savitribai Phule Girls' Hostel
      </label>
      <label className="grid gap-1 text-sm">
        City
        <Input name="city" defaultValue={profile?.city ?? ""} />
      </label>
      <label className="grid gap-1 text-sm">
        Profession
        <Input name="profession" defaultValue={profile?.profession ?? ""} />
      </label>
      {error ? <p className="text-sm text-maroon-800">{error}</p> : null}
      <Button disabled={busy} type="submit">
        {busy ? "Saving…" : mode === "create" ? "Create profile" : "Save profile"}
      </Button>
    </form>
  );
}
