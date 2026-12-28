"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import type { CSSProperties, ReactNode } from "react";
import { Toaster } from "sonner";
import type { BrowserConfig } from "@/lib/browser-config";
import { browserClient } from "@/lib/browser-client";
import { noticingSessionEnd } from "@/lib/noticing-session-end";
import type { PhotoLayout } from "@/lib/photo-layout";
import { queryClient } from "@/lib/query-client";
import { PhotoLayoutProvider } from "./photo-layout-provider";
import { SupabaseContext } from "./providers-context";

export { useOptionalSupabase, useSupabase } from "./providers-context";

// Toasts take their colours from the roles, so they follow the theme instead of staying light.
const toastStyle = {
  "--normal-bg": "var(--color-surface-raised)",
  "--normal-text": "var(--color-text)",
  "--normal-border": "var(--color-border-subtle)",
} as CSSProperties;
// Under the header, whose tabs and buttons can still be pressed, and clear of a phone's notch. Those about an upload come at the bottom
// instead (lib/upload-message.ts), level with the + button.
const toastOffset = { top: "var(--message-room)", bottom: "var(--message-rise)" };

// Member pages and the family link only: the Supabase client, the query cache, how photographs are laid out, and the toasts.
// The public pages never load this file.
export function AppProviders({ config, photoLayout, children }: { config: BrowserConfig | null; photoLayout: PhotoLayout; children: ReactNode }) {
  const client = config ? browserClient(config.url, config.anonKey, noticingSessionEnd()) : null;
  return (
    <QueryClientProvider client={queryClient()}>
      <SupabaseContext.Provider value={client}>
        <PhotoLayoutProvider first={photoLayout}>{children}</PhotoLayoutProvider>
        <Toaster position="top-center" style={toastStyle} offset={toastOffset} mobileOffset={toastOffset} />
      </SupabaseContext.Provider>
    </QueryClientProvider>
  );
}
