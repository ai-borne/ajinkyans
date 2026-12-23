import { ArchiveSkeleton } from "@/components/archive-skeleton";
import { LoadingScreen } from "@/components/loading-screen";
import { copy } from "@/content/copy";

export default function Loading() {
  return (
    <LoadingScreen title={copy.profile.meTitle}>
      <ArchiveSkeleton />
    </LoadingScreen>
  );
}
