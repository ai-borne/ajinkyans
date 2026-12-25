"use client";

import { useEffect } from "react";
import { useOptionalSupabase } from "@/components/providers-context";
import { clearDevice } from "@/lib/clear-device";
import { devicePhotos } from "@/lib/device-photos";
import { clearOldCopies } from "@/lib/old-copies";

/**
 * Keeps the photographs on the device in step with who is signed in: opened for that member, which removes whatever another
 * left, or wiped when nobody who may see photographs is here (`null`), and wiped when the sign-in service ends the session. Then those
 * still to be sent go too, but not for a `null`: the server may only have failed to look the member up.
 */
export function useDevicePhotosFor(memberId: string | null): void {
  const client = useOptionalSupabase();

  useEffect(() => {
    void (memberId ? devicePhotos().openFor(memberId) : devicePhotos().clear());
  }, [memberId]);

  useEffect(() => {
    void clearOldCopies();
  }, []);

  useEffect(() => {
    const { data } = client?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") void clearDevice();
    }) ?? { data: null };
    return () => data?.subscription.unsubscribe();
  }, [client]);
}
