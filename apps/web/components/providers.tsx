"use client";

import { createBrowserClient } from "@supabase/ssr";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import type { CoreClient } from "@ajinkyans/core/client";
import type { Database } from "@ajinkyans/core";
import { SupabaseContext } from "./providers-context";

export { useOptionalSupabase, useSupabase } from "./providers-context";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
const browsers = new Map<string, CoreClient>();

function browserClient(url: string, anonKey: string): CoreClient {
  const key = `${url}\n${anonKey}`;
  const existing = browsers.get(key);
  if (existing) return existing;
  const created = createBrowserClient<Database>(url, anonKey);
  browsers.set(key, created);
  return created;
}

export function AppProviders({
  url,
  anonKey,
  children,
}: {
  url: string;
  anonKey: string;
  children: ReactNode;
}) {
  const client = url && anonKey ? browserClient(url, anonKey) : null;
  return (
    <QueryClientProvider client={queryClient}>
      <SupabaseContext.Provider value={client}>
        {children}
        <Toaster position="top-center" />
      </SupabaseContext.Provider>
    </QueryClientProvider>
  );
}
