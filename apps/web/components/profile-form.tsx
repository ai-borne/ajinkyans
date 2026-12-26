"use client";

import { copy } from "@/content/copy";
import { useProfileCreate } from "@/view-models/use-profile-create";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

// A new member's first form: the number and the year, and a name only when one is needed. The rest waits in Settings
// (profile-edit-form.tsx).
export function ProfileForm({ suggestedName, vouchingEnabled }: { suggestedName?: string | null; vouchingEnabled?: boolean }) {
  const form = useProfileCreate({ suggestedName, vouchingEnabled });
  return (
    <form className="grid max-w-reading gap-4" onSubmit={form.onSubmit}>
      <label className="grid gap-1 text-base">
        {copy.profile.schoolNumber}
        <span className="text-text-muted">{copy.profile.schoolNumberExample}</span>
        <Input name="schoolNumber" inputMode="numeric" required autoFocus />
        <span className="text-text-muted">{copy.profile.numberLocks}</span>
      </label>
      <label className="grid gap-1 text-base">
        {copy.profile.passout}
        <span className="text-text-muted">{copy.profile.passoutExample}</span>
        <Input name="passoutYear" inputMode="numeric" required />
      </label>
      {form.showUsername ? (
        <label className="grid gap-1 text-base">
          {copy.profile.username}
          <Input name="username" autoComplete="nickname" required defaultValue={form.username} />
        </label>
      ) : null}
      {form.error ? (
        <p role="alert" className="text-base text-error">
          {form.error}
        </p>
      ) : null}
      <Button disabled={form.busy} type="submit">
        {form.busy ? copy.profile.saving : copy.profile.addPhotograph}
      </Button>
    </form>
  );
}
