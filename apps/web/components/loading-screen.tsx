import type { ReactNode } from "react";

// What a member screen shows between the tap and the server's answer: its own title, then soft shapes. Each screen's
// loading.tsx gives it the title and the shapes.
export function LoadingScreen({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <main className="grid gap-6" data-loading-screen="">
      {title ? <h1 className="text-4xl text-heading">{title}</h1> : null}
      {children}
    </main>
  );
}
