"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createProfileInputSchema, createProfileUpdateSchema, emptyToNull, type Profile } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { afterCreatePath, archiveAccessAfterCreate, profileCreateFields, profileWriteError } from "@/lib/profile-create";
import { useSupabase } from "@/components/providers";
import { useListsChanged } from "./use-lists-changed";

type ProfileFormOptions = {
  suggestedName?: string | null;
  vouchingEnabled?: boolean;
};

export function useProfileForm(mode: "create" | "edit", profile: Profile | null, options: ProfileFormOptions = {}) {
  const supabase = useSupabase();
  const router = useRouter();
  const listsChanged = useListsChanged();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nameTaken, setNameTaken] = useState(false);
  const fields = profileCreateFields({ suggestedName: options.suggestedName ?? null, nameTaken });
  const showUsername = mode === "edit" || fields.showUsername;

  function reportWriteError(failure: { code?: string; message?: string }) {
    const result = profileWriteError(failure);
    if (result.nameTaken) setNameTaken(true);
    setError(result.message);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = mode === "create" && !fields.showUsername ? fields.username : String(form.get("username") ?? "");
    const raw = {
      username,
      schoolNumber: String(form.get("schoolNumber") ?? profile?.school_number ?? ""),
      joiningYear: optionalYear(form.get("joiningYear")),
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
          setError(parsed.error.issues[0]?.message ?? copy.profile.check);
          return;
        }
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError || !userData.user) {
          setError(copy.profile.signInAgain);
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
          reportWriteError(insertError);
          return;
        }
        const founder = await fetch("/api/v1/auth/founder", { method: "POST" });
        if (!founder.ok && founder.status !== 403) toast.error(copy.profile.founderSkipped);
        const canEnterArchive = archiveAccessAfterCreate({
          vouchingEnabled: options.vouchingEnabled,
          founderPromoted: founder.ok,
        });
        router.push(afterCreatePath({ canEnterArchive, passoutYear: parsed.data.passoutYear }));
        router.refresh();
        return;
      }

      const parsed = createProfileUpdateSchema().safeParse(raw);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? copy.profile.check);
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
        reportWriteError(updateError);
        return;
      }
      toast.success(copy.profile.updated);
      // Every photograph card carries its uploader's name.
      listsChanged();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return {
    error,
    busy,
    onSubmit,
    showUsername,
    username: mode === "edit" ? (profile?.username ?? "") : fields.username,
  };
}

function optionalYear(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  return Number(text);
}
