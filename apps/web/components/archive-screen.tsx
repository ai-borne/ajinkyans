import type { FeedCard, Profile } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { canDeletePhoto } from "@/lib/photo-access";
import { ArchiveBrowser } from "./archive-browser";

// The Feed (no batch) or a Batch page, for one member. The page draws it after a tap; the layout beside it draws it with the
// first photographs when it is opened by its address.
export function ArchiveScreen({ profile, batchYear, photos }: { profile: Profile; batchYear: number | null; photos?: readonly FeedCard[] }) {
  return (
    <main>
      <ArchiveBrowser
        title={batchYear == null ? copy.nav.feed : copy.batch.title(batchYear)}
        presetBatch={batchYear ?? undefined}
        passoutYear={profile.passout_year}
        role={profile.role}
        memberId={profile.id}
        canRemove={canDeletePhoto(profile.role)}
        firstPhotos={photos}
      />
    </main>
  );
}
