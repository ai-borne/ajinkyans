"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import type { BrowserConfig } from "@/lib/browser-config";
import { browserClient } from "@/lib/browser-client";
import { SupabaseContext } from "./providers-context";

export { useOptionalSupabase, useSupabase } from "./providers-context";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

// Member pages only: the Supabase client, the query cache and the toasts. The public pages never load this file.
export function AppProviders({ config, children }: { config: BrowserConfig | null; children: ReactNode }) {
  const client = config ? browserClient(config.url, config.anonKey) : null;
  return (
    <QueryClientProvider client={queryClient}>
      <SupabaseContext.Provider value={client}>
        {children}
        <Toaster position="top-center" />
      </SupabaseContext.Provider>
    </QueryClientProvider>
  );
}
