import { useEffect } from "react";
import { clearDevicePhotos } from "@/lib/clear-device-photos";
import { clearUnsentPhotos } from "@/lib/clear-unsent-photos";
import { clearOldCopies } from "@/lib/old-copies";
import { tellSignedOut } from "@/lib/tell-signed-out";

// Draws nothing. It stands in the sign-in form, so on the home and sign-in pages, which only someone signed out ever sees, it
// wipes the photographs a member's visit left on the device, those still to be sent included: the net under every other way a session can end. Other
// open tabs hear of it and leave their member page. It loads nothing from the member pages.
export function WipeDevicePhotos() {
  useEffect(() => {
    void clearDevicePhotos();
    void clearUnsentPhotos();
    void clearOldCopies();
    tellSignedOut();
  }, []);
  return null;
}
