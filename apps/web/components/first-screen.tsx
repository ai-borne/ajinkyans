"use client";

import { type ReactNode, useState } from "react";
import { useDrawnByServer } from "@/view-models/use-drawn-by-server";

/**
 * A page that has an outline (loading.tsx) reaches the browser in a hidden block that a script then uncovers. A screen the
 * layout already has everything for is handed over here instead, above the outline, so it is in sight before any script
 * runs. It stays, with whatever the member has done on it, until they leave: when the server is asked again it draws none.
 * It is for that one opening only. If the browser's Back puts the same answer on the screen again, the page draws itself.
 */
export function FirstScreen({ screen, children }: { screen: ReactNode; children: ReactNode }) {
  const [kept] = useState(screen);
  return (useDrawnByServer() && kept) || children;
}
