"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createProfileUpdateSchema, type Profile } from "@ajinkyans/core";
import { useSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { profileWriteError } from "@/lib/profile-create";
import { profileFields, profileFormValues, sameProfileFields } from "@/lib/profile-fields";
import { reportRefusedSave } from "@/lib/refused-save";
import { useListsChanged } from "./use-lists-changed";
import { useUnsavedChanges } from "./use-unsaved-changes";

const typedIn = (form: HTMLFormElement) => {
  const data = new FormData(form);
  return profileFields((name) => data.get(name));
};

/**
 * The profile form in Settings. The boxes keep what is typed; this knows only whether it differs from what is saved. Save is
 * offered, and anything is sent, only then. The school number is not in the form, and the database refuses to change it.
 */
export function useProfileEdit(profile: Profile) {
  const supabase = useSupabase();
  const router = useRouter();
  const listsChanged = useListsChanged();
  const formRef = useRef<HTMLFormElement>(null);
  const values = profileFormValues(profile);
  const saved = useRef(profileFields((name) => values[name]));
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const look = useCallback(() => {
    if (formRef.current) setChanged(!sameProfileFields(typedIn(formRef.current), saved.current));
  }, []);

  // On a slow phone the boxes are there, and may be typed in, before this script is.
  useEffect(look, [look]);

  // The bar with Save has just come over the foot of the screen: the box being typed in moves clear of it, if it has to.
  useEffect(() => {
    if (changed) formRef.current?.querySelector(":focus")?.scrollIntoView({ block: "nearest" });
  }, [changed]);

  const discard = useCallback(() => {
    formRef.current?.reset();
    setChanged(false);
    setError(null);
  }, []);

  async function send(fields: ReturnType<typeof typedIn>): Promise<string | null> {
    const parsed = createProfileUpdateSchema().safeParse(fields);
    if (!parsed.success) return parsed.error.issues[0]?.message ?? copy.profile.check;
    const { data } = parsed;
    try {
      const { error: refused } = await supabase
        .from("profiles")
        .update({
          username: data.username,
          joining_year: data.joiningYear,
          passout_year: data.passoutYear,
          junior_house: data.juniorHouse,
          senior_house: data.seniorHouse,
          girls_hostel: data.girlsHostel,
          city: data.city,
          profession: data.profession,
        })
        .eq("id", profile.id);
      if (!refused) return null;
      reportRefusedSave("profile", refused.code);
      return profileWriteError(refused).message;
    } catch (lost) {
      return profileWriteError(lost instanceof Error ? lost : {}).message;
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = typedIn(form);
    if (busy || sameProfileFields(fields, saved.current)) return;
    setBusy(true);
    setError(null);
    const failed = await send(fields);
    setBusy(false);
    setError(failed);
    if (failed !== null) return;
    saved.current = fields;
    look();
    // Save goes away now, and it had the focus.
    form.focus({ preventScroll: true });
    toast.success(copy.profile.updated);
    // Every photograph card carries its uploader's name.
    listsChanged();
    router.refresh();
  }

  return { formRef, values, changed, busy, error, onChange: look, onSubmit, leaving: useUnsavedChanges(changed, discard) };
}
