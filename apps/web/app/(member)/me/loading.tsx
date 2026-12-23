import { AddFace, ArchiveHeaderOutline, ShareFace } from "@/components/archive-header";
import { ArchiveSkeleton } from "@/components/archive-skeleton";
import { LoadingScreen } from "@/components/loading-screen";
import { copy } from "@/content/copy";

export default function Loading() {
  return (
    <LoadingScreen>
      <ArchiveHeaderOutline title={copy.profile.meTitle} stacked faces={[ShareFace, AddFace]} />
      <ArchiveSkeleton />
    </LoadingScreen>
  );
}
