"use client";

import { useId } from "react";
import { copy } from "@/content/copy";
import { useNotificationChoices } from "@/view-models/use-notification-choices";
import { SwitchRow } from "./ui/switch-row";

const words = copy.settings.emails;

// Settings' "Emails", which the link in a tag email opens. Its heading is the Settings section it sits in.
export function EmailsSetting() {
  const setting = useNotificationChoices();
  const bell = useId();
  return (
    <div className="grid max-w-reading justify-items-start gap-grid-2">
      <SwitchRow label={words.tag} on={setting.tagEmail} disabled={!setting.canSwitch} onChange={setting.setTagEmail} describedBy={bell} />
      <p id={bell} className="text-small text-text-muted">
        {words.bell}
      </p>
      {setting.loading ? <p role="status">{words.loading}</p> : null}
      {setting.failed ? <p role="alert">{words.loadFailed}</p> : null}
    </div>
  );
}
