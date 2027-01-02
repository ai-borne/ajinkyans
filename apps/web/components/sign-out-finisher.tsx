"use client";

import { useUnfinishedSignOut } from "@/view-models/use-unfinished-sign-out";

// Draws nothing. It stands in the member frame while a sign-out on this phone is still to be finished, often another member's: whoever is
// signed in now is told nothing about it.
export function SignOutFinisher() {
  useUnfinishedSignOut();
  return null;
}
