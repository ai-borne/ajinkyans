"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createProfileInputSchema } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { afterCreatePath, archiveAccessAfterCreate, profileCreateFields, profileWriteError } from "@/lib/profile-create";
import { profileFields } from "@/lib/profile-fields";
import { reportRefusedSave } from "@/lib/refused-save";
import { useSupabase } from "@/components/providers";

type Options = {
  suggestedName?: string | null;
  vouchingEnabled?: boolean;
};

/** A new member's first form. What they change later is use-profile-edit.ts. */
export function useProfileCreate(options: Options = {}) {
  const supabase = useSupabase();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nameTaken, setNameTaken] = useState(false);
  const fields = profileCreateFields({ suggestedName: options.suggestedName ?? null, nameTaken });

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const typed = profileFields((name) => form.get(name));
    const raw = {
      ...typed,
      username: fields.showUsername ? typed.username : fields.username,
      schoolNumber: String(form.get("schoolNumber") ?? ""),
    };
    setBusy(true);
    setError(null);
    try {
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
        reportRefusedSave("profile", insertError.code);
        const failure = profileWriteError(insertError);
        if (failure.nameTaken) setNameTaken(true);
        setError(failure.message);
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
    } finally {
      setBusy(false);
    }
  }

  return { error, busy, onSubmit, showUsername: fields.showUsername, username: fields.username };
}
