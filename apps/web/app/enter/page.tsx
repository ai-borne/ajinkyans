import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";

export const metadata = { robots: { index: false, follow: false } };

export default async function EnterPage() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/login");
  if (!viewer.profile) redirect("/onboarding");
  if (viewer.profile.status !== "vouched") redirect("/waiting");
  redirect("/archive");
}
