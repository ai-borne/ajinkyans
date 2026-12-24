import type { ReactNode } from "react";
import { PageTitle } from "./ui/page-title";

// What a member screen shows between the tap and the server's answer: its own title, then soft shapes. Each screen's
// loading.tsx gives it the title and the shapes.
export function LoadingScreen({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <main className="grid gap-6" data-loading-screen="">
      {title ? <PageTitle>{title}</PageTitle> : null}
      {children}
    </main>
  );
}
