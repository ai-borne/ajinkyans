import { MyPhotos } from "@/components/my-photos";
import { UploadForm } from "@/components/upload-form";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { canDeletePhoto } from "@/lib/photo-access";
import { addRequest } from "@/lib/upload-entry";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.profile.meTitle, robots: { index: false, follow: false } };

type Query = Record<string, string | string[] | undefined>;

// The Me tab: the member's own photographs, and adding one in a sheet. ?add=1 (from the Feed's Add button, an empty
// archive or a new profile) opens the sheet at once, with a valid ?batch= filled in.
export default async function MePage({ searchParams }: { searchParams: Promise<Query> }) {
  const viewer = await requireVouched();
  const profile = viewer.profile!;
  const add = addRequest(await searchParams);
  return (
    <MyPhotos
      owner={{ id: profile.id, username: profile.username, schoolNumber: profile.school_number }}
      role={profile.role}
      startAdding={add.open}
      canRemove={canDeletePhoto(profile.role)}
    >
      <p className="max-w-xl text-text-muted">{copy.upload.lede}</p>
      <UploadForm siteKey={workerEnv().TURNSTILE_SITE_KEY ?? ""} batchYear={add.batchYear} />
    </MyPhotos>
  );
}
