"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { MEMBER_PATHS } from "@/lib/member-nav";

export type SettingsRow = { id: string; title: string; href: string };

/**
 * The Settings list beside or before the page it opens. An outline fetched ahead brings no list, since nobody is looked up for
 * one, so the last list stays until the page itself comes with its own (as in components/member-shell.tsx).
 * `beside` is the section a wide screen shows next to the list: the open one, or the first when only the list is asked for.
 */
export function useSettingsList(rows: SettingsRow[] | null) {
  const pathname = usePathname();
  const [kept, setKept] = useState(rows);
  if (rows && rows !== kept) setKept(rows);
  const shown = rows ?? kept;
  return {
    rows: (shown ?? []).map((row, index) => {
      const current = row.href === pathname;
      return { ...row, current, beside: current || (index === 0 && pathname === MEMBER_PATHS.settings) };
    }),
    listOnly: pathname === MEMBER_PATHS.settings,
  };
}
