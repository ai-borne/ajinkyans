import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { forgetPhotoAt } from "@/lib/gone-photos";

/** On a not-found page: if it was a photograph's, the device keeps no copy of it. */
export function useGonePhotoPage(): void {
  const path = usePathname();
  useEffect(() => forgetPhotoAt(path), [path]);
}
