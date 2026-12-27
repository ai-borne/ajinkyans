"use client";

import type { SignInProvider } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { AccountReturn } from "@/lib/account-return";
import { useConnectSignIn } from "@/view-models/use-connect-sign-in";
import { Button } from "./ui/button";
import { SectionTitle } from "./ui/section-title";

const words = copy.settings.signIns;

// Settings, Account: the ways this member signs in, with a button for each that is not connected yet.
export function ConnectSignIns(props: { signIns: readonly SignInProvider[]; offered: readonly SignInProvider[]; back: AccountReturn | null }) {
  const { rows, busy, connect, notice, error } = useConnectSignIn(props);
  if (rows.length < 2) return null;
  return (
    <section className="grid w-full gap-grid-1">
      <SectionTitle>{words.title}</SectionTitle>
      <p className="text-base text-text-muted">{words.explain}</p>
      <ul className="grid divide-y divide-border-subtle">
        {rows.map(({ provider, name, connected, label }) => (
          <li key={provider} className="flex min-h-touch items-center justify-between gap-grid-2 py-1 text-base text-text">
            {name}
            {connected ? (
              <span className="text-text-muted">{words.connected}</span>
            ) : (
              <Button type="button" variant="outline" disabled={busy} onClick={() => void connect(provider)}>
                {label}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {notice ? (
        <p role="status" className="text-base text-text">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-base text-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
