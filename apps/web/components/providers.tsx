"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CSSProperties, ReactNode } from "react";
import { Toaster } from "sonner";
import type { BrowserConfig } from "@/lib/browser-config";
import { browserClient } from "@/lib/browser-client";
import { SupabaseContext } from "./providers-context";

export { useOptionalSupabase, useSupabase } from "./providers-context";

// Toasts take their colours from the roles, so they follow the theme instead of staying light.
const toastStyle = {
  "--normal-bg": "var(--color-surface-raised)",
  "--normal-text": "var(--color-text)",
  "--normal-border": "var(--color-border)",
} as CSSProperties;

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

// Member pages only: the Supabase client, the query cache and the toasts. The public pages never load this file.
export function AppProviders({ config, children }: { config: BrowserConfig | null; children: ReactNode }) {
  const client = config ? browserClient(config.url, config.anonKey) : null;
  return (
    <QueryClientProvider client={queryClient}>
      <SupabaseContext.Provider value={client}>
        {children}
        <Toaster position="top-center" style={toastStyle} />
      </SupabaseContext.Provider>
    </QueryClientProvider>
  );
}
