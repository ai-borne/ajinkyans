"use client";

import { createBrowserClient } from "@supabase/ssr";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import type { CoreClient } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import type { Database } from "@ajinkyans/core";

const SupabaseContext = createContext<CoreClient | null>(null);

export function useSupabase() {
  const client = useContext(SupabaseContext);
  if (!client) throw new Error(copy.errors.supabaseMissing);
  return client;
}

export function useOptionalSupabase() {
  return useContext(SupabaseContext);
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
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  const [client] = useState(() =>
    url && anonKey ? createBrowserClient<Database>(url, anonKey) : null,
  );
  return (
    <QueryClientProvider client={queryClient}>
      <SupabaseContext.Provider value={client}>
        {children}
        <Toaster position="top-center" />
      </SupabaseContext.Provider>
    </QueryClientProvider>
  );
}
