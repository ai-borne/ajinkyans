"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { NotificationChoices } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { readChoices, saveChoices } from "@/lib/notification-choices-request";

const queryKey = ["notification-choices"] as const;

/**
 * Settings' Emails: the member's own choice, as the server has it. A switch moves at once and is saved behind it; if that fails it goes
 * back, and says so. Until the server has said which it is, there is nothing to switch.
 */
export function useNotificationChoices() {
  const queries = useQueryClient();
  const query = useQuery({ queryKey, queryFn: () => readChoices(), staleTime: 0 });
  const [asked, setAsked] = useState<NotificationChoices | null>(null);
  // One change at a time, even before the busy state has drawn.
  const inFlight = useRef(false);
  const choices = asked ?? query.data;

  async function choose(next: NotificationChoices) {
    if (inFlight.current) return;
    inFlight.current = true;
    setAsked(next);
    try {
      await queries.cancelQueries({ queryKey });
      queries.setQueryData(queryKey, await saveChoices(next));
    } catch {
      toast.error(copy.settings.emails.saveFailed);
    } finally {
      inFlight.current = false;
      setAsked(null);
    }
  }

  return {
    tagEmail: choices?.tagEmail ?? false,
    canSwitch: query.data !== undefined && asked === null,
    loading: query.isLoading,
    failed: query.isError && query.data === undefined,
    setTagEmail: (tagEmail: boolean) => void choose({ tagEmail }),
  };
}
