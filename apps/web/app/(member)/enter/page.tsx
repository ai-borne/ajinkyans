import { redirect } from "next/navigation";
import { enterPath } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { robots: { index: false, follow: false } };

export default async function EnterPage() {
  redirect(enterPath(await getViewer()));
}
