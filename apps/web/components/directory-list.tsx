"use client";

import { copy } from "@/content/copy";
import { useDirectory } from "@/view-models/use-directory";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";

export function DirectoryList({ siteKey }: { siteKey: string }) {
  const directory = useDirectory();
  return (
    <div className="grid gap-4">
      <label className="grid max-w-xs gap-1 text-base">
        {copy.directory.schoolNumber}
        <Input value={directory.search} inputMode="numeric" onChange={(event) => directory.setSearch(event.target.value)} />
      </label>
      <TurnstileField siteKey={siteKey} action="vouch" onToken={directory.onToken} />
      {directory.loading ? <p>{copy.directory.loading}</p> : null}
      {directory.profiles.length === 0 && !directory.loading ? <p>{copy.directory.empty}</p> : null}
      <ul className="grid gap-3">
        {directory.profiles.map((profile) => (
          <li key={profile.id}>
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{profile.username}</p>
                <p className="text-small text-text-muted">
                  {copy.directory.span(profile.school_number, profile.joining_year, profile.passout_year)}
                </p>
              </div>
              <Button
                disabled={!directory.token || directory.busyId === profile.id}
                onClick={() => void directory.vouch(profile.id, profile.school_number)}
                type="button"
              >
                {copy.directory.vouch(profile.school_number)}
              </Button>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
