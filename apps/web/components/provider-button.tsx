import type { SignInProvider } from "@ajinkyans/core";
import type { ReactNode } from "react";
import { Button } from "./ui/button";

/** A way to sign in that a page offers. Its mark, colours and words come from the server (components/sign-in.tsx). */
export type SignInOffer = { provider: SignInProvider; mark: ReactNode; look: string; label: string; opening: string };

// One provider's own button: its mark, its words, its colours. Every provider's is the same size, which Apple requires.
export function ProviderButton({ mark, look, label, opening, busy, disabled, onPress }: SignInOffer & { busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Button className={`w-full gap-0 border text-lg ${look}`} variant={null} disabled={disabled} onClick={onPress} type="button">
      {mark}
      {busy ? opening : label}
    </Button>
  );
}
