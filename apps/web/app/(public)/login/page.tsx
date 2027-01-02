import { redirect } from "next/navigation";
import { SignIn } from "@/components/sign-in";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { homePath, loginErrorCopy } from "@/lib/member-route";
import { signOutIsUnfinished } from "@/lib/unfinished-sign-out";
import { getViewer } from "@/lib/viewer";
import { PageTitle } from "@/components/ui/page-title";

export const metadata = { title: copy.login.title, robots: { index: false, follow: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const viewer = await getViewer();
  const next = homePath(viewer);
  if (next !== "/") redirect(next);
  const notice = loginErrorCopy(params.error);
  return (
    <main className="grid gap-4">
      <PageTitle>{copy.login.title}</PageTitle>
      <p className="max-w-reading text-text-muted">{copy.login.lede}</p>
      {notice ? <p className="max-w-reading text-base text-error">{notice}</p> : null}
      <SignIn env={workerEnv()} unfinished={await signOutIsUnfinished()} />
    </main>
  );
}
