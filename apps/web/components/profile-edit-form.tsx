"use client";

import { useId, type ReactNode } from "react";
import { JUNIOR_HOUSES, SENIOR_HOUSES, type Profile } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { keepSaveBarHeight } from "@/lib/bar-heights";
import { useProfileEdit } from "@/view-models/use-profile-edit";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { SectionTitle } from "./ui/section-title";
import { Select } from "./ui/select";
import { UnsavedQuestion } from "./unsaved-question";

function Group({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-4">
      <SectionTitle id={titleId}>{title}</SectionTitle>
      {children}
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-base">
      {label}
      {children}
    </label>
  );
}

function HouseSelect({ houses, ...select }: { houses: typeof JUNIOR_HOUSES | typeof SENIOR_HOUSES; name: string; defaultValue: string }) {
  return (
    <Select {...select}>
      <option value="">{copy.none}</option>
      {houses.map((house) => (
        <option key={house.value} value={house.value}>
          {house.label}
        </option>
      ))}
    </Select>
  );
}

// The member's own profile, in two groups. The number they joined with is locked, so it is words and not a box. Save comes only
// after a change, in a bar that stays in reach however long the form is, and leaving with a change asks first.
export function ProfileEditForm({ profile }: { profile: Profile }) {
  const { formRef, values, changed, busy, error, onChange, onSubmit, leaving } = useProfileEdit(profile);
  return (
    <>
      <form
        ref={formRef}
        tabIndex={-1}
        data-unsaved={changed ? "" : undefined}
        className="grid gap-grid-4 focus-visible:outline-hidden data-unsaved:save-bar-room"
        onChange={onChange}
        onSubmit={onSubmit}
      >
        <Group title={copy.profile.school}>
          <p className="text-base text-text-muted">{copy.profile.locked(profile.school_number)}</p>
          <Labelled label={copy.profile.joining}>
            <Input name="joiningYear" inputMode="numeric" defaultValue={values.joiningYear} />
          </Labelled>
          <Labelled label={copy.profile.passout}>
            <Input name="passoutYear" inputMode="numeric" required defaultValue={values.passoutYear} />
          </Labelled>
          <Labelled label={copy.profile.junior}>
            <HouseSelect name="juniorHouse" houses={JUNIOR_HOUSES} defaultValue={values.juniorHouse} />
          </Labelled>
          <Labelled label={copy.profile.senior}>
            <HouseSelect name="seniorHouse" houses={SENIOR_HOUSES} defaultValue={values.seniorHouse} />
          </Labelled>
          <label className="flex min-h-touch items-center gap-2 text-base">
            <input name="girlsHostel" type="checkbox" defaultChecked={values.girlsHostel !== null} />
            {copy.profile.hostel}
          </label>
        </Group>
        <Group title={copy.profile.now}>
          <Labelled label={copy.profile.username}>
            <Input name="username" autoComplete="nickname" required defaultValue={values.username} />
          </Labelled>
          <Labelled label={copy.profile.city}>
            <Input name="city" autoComplete="address-level2" defaultValue={values.city} />
          </Labelled>
          <Labelled label={copy.profile.profession}>
            <Input name="profession" autoComplete="organization-title" defaultValue={values.profession} />
          </Labelled>
        </Group>
        {changed ? (
          <div ref={keepSaveBarHeight} className="save-bar border-t border-border-subtle bg-surface-raised">
            <div className="mx-auto grid max-w-6xl gap-grid-1 px-gutter py-grid-1">
              {error ? (
                <p role="alert" className="text-base text-error">
                  {error}
                </p>
              ) : null}
              <Button disabled={busy} type="submit" className="md:justify-self-end">
                {busy ? copy.profile.saving : copy.profile.save}
              </Button>
            </div>
          </div>
        ) : null}
      </form>
      <UnsavedQuestion {...leaving} />
    </>
  );
}
