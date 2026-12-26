import { MyPhotos } from "@/components/archive-browser";
import { copy } from "@/content/copy";
import { TAB_KEPT_SECONDS } from "@/lib/kept-tabs";
import { canDeletePhoto } from "@/lib/photo-access";
import { addRequest } from "@/lib/upload-entry";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.profile.meTitle, robots: { index: false, follow: false } };
export const unstable_dynamicStaleTime = TAB_KEPT_SECONDS;

type Query = Record<string, string | string[] | undefined>;

// The Me tab: the member's own photographs. ?add=1 (from an empty archive, a new profile, or the floating Add button before the script
// is here) opens the upload sheet at once, with a valid ?batch= filled in.
export default async function MePage({ searchParams }: { searchParams: Promise<Query> }) {
  const viewer = await requireVouched();
  const profile = viewer.profile!;
  return <MyPhotos owner={{ id: profile.id }} role={profile.role} add={addRequest(await searchParams)} canRemove={canDeletePhoto(profile.role)} />;
}
