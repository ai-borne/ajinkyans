"use client";

import { askSignInLink, SIGN_IN_PROVIDERS, type SignInProvider } from "@ajinkyans/core";
import { useCallback, useState } from "react";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import type { AccountReturn } from "@/lib/account-return";
import { deviceDiagnostics } from "@/lib/diagnostics";

const words = copy.settings.signIns;
/** Where Google and Apple lead back to, exactly as the sign-in service is told to allow. */
export const CONNECTED_PATH = "/auth/connected";

const isOurs = (how: AccountReturn | null): how is keyof typeof words.back => how !== null && how in words.back;

/**
 * The ways this member signs in, and connecting another: the database is told first that they asked, since it refuses a second
 * sign-in nobody asked for, and then Google's or Apple's own page opens. `back` is how the last such visit ended.
 */
export function useConnectSignIn({ signIns, offered, back }: { signIns: readonly SignInProvider[]; offered: readonly SignInProvider[]; back: AccountReturn | null }) {
  const client = useOptionalSupabase();
  const [busy, setBusy] = useState<SignInProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connect = useCallback(
    async (provider: SignInProvider) => {
      if (!client) return;
      setBusy(provider);
      setError(null);
      const fail = (why: { step: "ask" | "request"; status?: number; code?: string; error?: unknown }) => {
        deviceDiagnostics().report({ area: "connect", ...why });
        setError(words.failed);
        setBusy(null);
      };
      const asked = await askSignInLink(client, provider);
      if (!asked.ok) return fail({ step: "ask", code: asked.code });
      try {
        const { error: refused } = await client.auth.linkIdentity({ provider, options: { redirectTo: `${window.location.origin}${CONNECTED_PATH}` } });
        if (refused) fail({ step: "request", status: refused.status, code: refused.code });
      } catch (problem) {
        fail({ step: "request", error: problem });
      }
    },
    [client],
  );

  return {
    rows: SIGN_IN_PROVIDERS.filter((provider) => signIns.includes(provider) || offered.includes(provider)).map((provider) => ({
      provider,
      name: words.names[provider],
      connected: signIns.includes(provider),
      label: busy === provider ? words.connecting : words.connect[provider],
    })),
    busy: busy !== null,
    connect,
    notice: isOurs(back) && !error ? words.back[back] : null,
    error,
  };
}
