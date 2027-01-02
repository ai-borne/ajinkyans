"use client";

import { useGonePhotoPage } from "@/view-models/use-gone-photo-page";
import { NotFoundMessage } from "./not-found-message";

// A photograph or a batch that is not there. The member layout around it has drawn the header and the tabs.
export function MemberNotFound() {
  useGonePhotoPage();
  return <NotFoundMessage />;
}
