"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useSettingsList, type SettingsRow } from "@/view-models/use-settings-list";
import { PageTitle } from "./ui/page-title";

// Settings: the list of sections and the open one. A phone shows one of the two, and a wider screen both, side by side. The page
// beside the list is hidden on a phone at /settings, unless something was typed in it and the phone was then turned upright.
export function SettingsShell({ rows: given, children }: { rows: SettingsRow[] | null; children: ReactNode }) {
  const { rows, listOnly } = useSettingsList(given);
  const hasList = rows.length > 0;
  return (
    <main className="grid gap-grid-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div data-settings-list="" className={cn("grid content-start gap-grid-3", !listOnly && "max-md:hidden")}>
        <PageTitle as={listOnly ? undefined : "p"}>{copy.nav.settings}</PageTitle>
        {hasList ? (
          <nav aria-label={copy.settings.list}>
            <ul className="grid divide-y divide-border-subtle">
              {rows.map((row) => (
                <li key={row.id}>
                  <Link
                    href={row.href}
                    aria-current={row.current ? "page" : undefined}
                    className={cn(
                      "touch-target w-full justify-between gap-grid-1 py-1 text-base text-text focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus md:px-grid-1",
                      row.beside && "md:bg-surface-sunken md:font-medium md:text-action",
                    )}
                  >
                    {row.title}
                    <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>
      <div data-settings-pane="" className={cn(listOnly && hasList && "max-md:not-has-[[data-unsaved]]:hidden")}>
        {children}
      </div>
    </main>
  );
}
