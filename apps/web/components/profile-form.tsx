"use client";

import { JUNIOR_HOUSES, SENIOR_HOUSES, type Profile } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { useProfileForm } from "@/view-models/use-profile";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Select } from "./ui/select";

export function ProfileForm({
  mode,
  profile,
  suggestedName,
  vouchingEnabled,
}: {
  mode: "create" | "edit";
  profile: Profile | null;
  suggestedName?: string | null;
  vouchingEnabled?: boolean;
}) {
  const form = useProfileForm(mode, profile, { suggestedName, vouchingEnabled });
  return (
    <form className="grid max-w-reading gap-4" onSubmit={form.onSubmit}>
      <label className="grid gap-1 text-base">
        {copy.profile.schoolNumber}
        {mode === "create" ? <span className="text-text-muted">{copy.profile.schoolNumberExample}</span> : null}
        <Input
          name="schoolNumber"
          inputMode="numeric"
          required
          autoFocus={mode === "create"}
          readOnly={mode === "edit"}
          defaultValue={profile?.school_number ?? ""}
        />
        {mode === "create" ? <span className="text-text-muted">{copy.profile.numberLocks}</span> : null}
      </label>
      <label className="grid gap-1 text-base">
        {copy.profile.passout}
        {mode === "create" ? <span className="text-text-muted">{copy.profile.passoutExample}</span> : null}
        <Input name="passoutYear" inputMode="numeric" required defaultValue={profile?.passout_year ?? ""} />
      </label>
      {form.showUsername ? (
        <label className="grid gap-1 text-base">
          {copy.profile.username}
          <Input name="username" required defaultValue={form.username} />
        </label>
      ) : null}
      {mode === "edit" ? <ProfileDetails profile={profile} /> : null}
      {form.error ? <p className="text-base text-error">{form.error}</p> : null}
      <Button disabled={form.busy} type="submit">
        {form.busy ? copy.profile.saving : mode === "create" ? copy.profile.addPhotograph : copy.profile.save}
      </Button>
    </form>
  );
}

function ProfileDetails({ profile }: { profile: Profile | null }) {
  return (
    <>
      <label className="grid gap-1 text-base">
        {copy.profile.joining}
        <Input name="joiningYear" inputMode="numeric" defaultValue={profile?.joining_year ?? ""} />
      </label>
      <label className="grid gap-1 text-base">
        {copy.profile.junior}
        <Select name="juniorHouse" defaultValue={profile?.junior_house ?? ""}>
          <option value="">{copy.none}</option>
          {JUNIOR_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="grid gap-1 text-base">
        {copy.profile.senior}
        <Select name="seniorHouse" defaultValue={profile?.senior_house ?? ""}>
          <option value="">{copy.none}</option>
          {SENIOR_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex min-h-touch items-center gap-2 text-base">
        <input name="girlsHostel" type="checkbox" defaultChecked={profile?.girls_hostel ?? false} />
        {copy.profile.hostel}
      </label>
      <label className="grid gap-1 text-base">
        {copy.profile.city}
        <Input name="city" defaultValue={profile?.city ?? ""} />
      </label>
      <label className="grid gap-1 text-base">
        {copy.profile.profession}
        <Input name="profession" defaultValue={profile?.profession ?? ""} />
      </label>
    </>
  );
}
