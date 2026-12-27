import { notFound } from "next/navigation";
import { SettingsSection } from "@/components/settings-section";
import { accountReturn } from "@/lib/account-return";
import { settingsPage } from "@/lib/settings-sections";
import { requireVouched } from "@/lib/viewer";

type Props = { params: Promise<{ section: string }>; searchParams?: Promise<Record<string, unknown>> };

export async function generateMetadata({ params }: Props) {
  return { title: settingsPage((await params).section)?.title, robots: { index: false, follow: false } };
}

// One section at its own address. Which there are, and which this member has, is decided in lib/settings-sections.ts.
export default async function SectionPage({ params, searchParams }: Props) {
  const viewer = await requireVouched();
  const section = settingsPage((await params).section);
  if (!section) notFound();
  return <SettingsSection section={section} profile={viewer.profile!} signIns={viewer.signIns} back={accountReturn((await searchParams) ?? {})} />;
}
