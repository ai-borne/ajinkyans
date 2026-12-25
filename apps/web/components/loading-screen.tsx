import type { ReactNode } from "react";
import { PageTitle } from "./ui/page-title";

// What a member screen shows between the tap and the server's answer: its own title, then soft shapes. Each screen's
// loading.tsx gives it the title and the shapes. In Settings the title and the <main> are already there, in the layout.
export function LoadingScreen({ title, inMain = false, children }: { title?: string; inMain?: boolean; children: ReactNode }) {
  const Around = inMain ? "div" : "main";
  return (
    <Around className="grid gap-6" data-loading-screen="">
      {title ? <PageTitle>{title}</PageTitle> : null}
      {children}
    </Around>
  );
}
