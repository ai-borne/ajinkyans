"use client";

import { createContext, useContext } from "react";
import type { CoreClient } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";

export const SupabaseContext = createContext<CoreClient | null>(null);

export function useSupabase() {
  const client = useContext(SupabaseContext);
  if (!client) throw new Error(copy.errors.supabaseMissing);
  return client;
}

export function useOptionalSupabase() {
  return useContext(SupabaseContext);
}