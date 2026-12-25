import { ArchiveSkeleton } from "@/components/archive-skeleton";
import { LoadingScreen } from "@/components/loading-screen";
import { PhotoPageTitle } from "@/components/photo-page-title";
import { copy } from "@/content/copy";

export default function Loading() {
  return (
    <LoadingScreen>
      <PhotoPageTitle>{copy.profile.meTitle}</PhotoPageTitle>
      <ArchiveSkeleton />
    </LoadingScreen>
  );
}
