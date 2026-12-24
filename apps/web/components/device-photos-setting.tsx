"use client";

import { copy } from "@/content/copy";
import { useDevicePhotosSetting } from "@/view-models/use-device-photos-setting";
import { Button } from "./ui/button";

// Settings' "Photos on this device": what is kept and for how long, the space it uses, a switch, and a button that removes it
// all. Its heading is the Settings section it sits in. The status is always one line, so nothing moves when the count arrives.
export function DevicePhotosSetting({ memberId }: { memberId: string }) {
  const setting = useDevicePhotosSetting(memberId);
  return (
    <div className="grid max-w-reading justify-items-start gap-grid-2">
      <p className="text-small text-text-muted">{setting.lede}</p>
      <label className="flex min-h-touch w-full cursor-pointer items-center justify-between gap-grid-2 text-base text-text has-[:disabled]:cursor-default">
        {copy.settings.devicePhotos.keep}
        <input
          type="checkbox"
          role="switch"
          checked={setting.on}
          disabled={!setting.canSwitch}
          onChange={(event) => void setting.setOn(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="flex h-7 w-12 shrink-0 items-center rounded-full border border-border bg-surface-raised p-0.5 before:size-5 before:rounded-full before:bg-text-muted before:transition-transform motion-reduce:before:transition-none peer-checked:border-action peer-checked:bg-action peer-checked:before:translate-x-5 peer-checked:before:bg-on-action peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface"
        />
      </label>
      <p role="status" className="text-base text-text">
        {setting.status}
      </p>
      <Button type="button" variant="outline" disabled={!setting.canRemove} onClick={() => void setting.removeAll()}>
        {copy.settings.devicePhotos.remove}
      </Button>
    </div>
  );
}
