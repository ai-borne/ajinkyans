"use client";

import { copy } from "@/content/copy";
import { useAdmin } from "@/view-models/use-admin";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function AdminPanel() {
  const admin = useAdmin();
  return (
    <div className="grid gap-6">
      <form className="grid max-w-md gap-3" onSubmit={admin.onSubmit}>
        <label className="grid gap-1 text-base">
          {copy.admin.schoolNumber}
          <Input name="schoolNumber" inputMode="numeric" required />
        </label>
        <label className="grid gap-1 text-base">
          {copy.admin.passout}
          <Input name="year" inputMode="numeric" required />
        </label>
        <Button disabled={admin.busy} type="submit">
          {copy.admin.appoint}
        </Button>
      </form>
      <ul className="grid gap-2 text-base">
        {admin.captains.map((captain) => (
          <li key={captain.passout_year}>{copy.admin.row(captain.passout_year, captain.profile_id)}</li>
        ))}
      </ul>
    </div>
  );
}
