"use client";

import { copy } from "@/content/copy";
import { useDevicePhotosSetting } from "@/view-models/use-device-photos-setting";
import { Button } from "./ui/button";
import { SwitchRow } from "./ui/switch-row";

// Settings' "Photos on this device": what is kept and for how long, the space it uses, a switch, and a button that removes it
// all. Its heading is the Settings section it sits in. The status is always one line, so nothing moves when the count arrives.
export function DevicePhotosSetting({ memberId }: { memberId: string }) {
  const setting = useDevicePhotosSetting(memberId);
  return (
    <div className="grid max-w-reading justify-items-start gap-grid-2">
      <p className="text-small text-text-muted">{setting.lede}</p>
      <SwitchRow label={copy.settings.devicePhotos.keep} on={setting.on} disabled={!setting.canSwitch} onChange={(on) => void setting.setOn(on)} />
      <p role="status" className="text-base text-text">
        {setting.status}
      </p>
      <Button type="button" variant="outline" disabled={!setting.canRemove} onClick={() => void setting.removeAll()}>
        {copy.settings.devicePhotos.remove}
      </Button>
    </div>
  );
}
