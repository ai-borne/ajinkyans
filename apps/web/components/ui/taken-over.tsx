"use client";

import type { ReactNode } from "react";

const takeFocus = (words: HTMLParagraphElement | null) => words?.focus();

/**
 * Words that take the place of the button the member has just pressed: a question before something is done, or what came of it.
 * The focus goes to them. Otherwise it would be lost with the button, and a screen reader would say nothing of them.
 */
export function TakenOver({ role, children }: { role?: "status"; children: ReactNode }) {
  return (
    <p ref={takeFocus} role={role} tabIndex={-1} className="text-base text-text focus-visible:outline-hidden">
      {children}
    </p>
  );
}
