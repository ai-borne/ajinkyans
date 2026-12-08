"use client";

import { JUNIOR_HOUSES, SENIOR_HOUSES, type Profile } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { useProfileForm } from "@/view-models/use-profile";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const selectClass = "h-10 rounded-md border border-maroon-800/20 bg-white px-3";

export function ProfileForm({
  mode,
  profile,
  suggestedName,
}: {
  mode: "create" | "edit";
  profile: Profile | null;
  suggestedName?: string | null;
}) {
  const form = useProfileForm(mode, profile);
  return (
    <form className="grid max-w-xl gap-4" onSubmit={form.onSubmit}>
      <label className="grid gap-1 text-sm">
        {copy.profile.schoolNumber}
        <Input
          name="schoolNumber"
          inputMode="numeric"
          required
          autoFocus={mode === "create"}
          readOnly={mode === "edit"}
          defaultValue={profile?.school_number ?? ""}
        />
      </label>
      <label className="grid gap-1 text-sm">
        {copy.profile.passout}
        <Input name="passoutYear" inputMode="numeric" required defaultValue={profile?.passout_year ?? ""} />
      </label>
      <label className="grid gap-1 text-sm">
        {copy.profile.username}
        <Input name="username" required defaultValue={profile?.username ?? suggestedName ?? ""} />
      </label>
      {mode === "edit" ? <ProfileDetails profile={profile} /> : null}
      {form.error ? <p className="text-sm text-maroon-800">{form.error}</p> : null}
      <Button disabled={form.busy} type="submit">
        {form.busy ? copy.profile.saving : mode === "create" ? copy.profile.enter : copy.profile.save}
      </Button>
    </form>
  );
}

function ProfileDetails({ profile }: { profile: Profile | null }) {
  return (
    <>
      <label className="grid gap-1 text-sm">
        {copy.profile.joining}
        <Input name="joiningYear" inputMode="numeric" defaultValue={profile?.joining_year ?? ""} />
      </label>
      <label className="grid gap-1 text-sm">
        {copy.profile.junior}
        <select name="juniorHouse" defaultValue={profile?.junior_house ?? ""} className={selectClass}>
          <option value="">{copy.none}</option>
          {JUNIOR_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        {copy.profile.senior}
        <select name="seniorHouse" defaultValue={profile?.senior_house ?? ""} className={selectClass}>
          <option value="">{copy.none}</option>
          {SENIOR_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input name="girlsHostel" type="checkbox" defaultChecked={profile?.girls_hostel ?? false} />
        {copy.profile.hostel}
      </label>
      <label className="grid gap-1 text-sm">
        {copy.profile.city}
        <Input name="city" defaultValue={profile?.city ?? ""} />
      </label>
      <label className="grid gap-1 text-sm">
        {copy.profile.profession}
        <Input name="profession" defaultValue={profile?.profession ?? ""} />
      </label>
    </>
  );
}
