import { ArchiveSkeleton } from "@/components/archive-skeleton";
import { BatchHeaderOutline } from "@/components/batch-header-outline";
import { LoadingScreen } from "@/components/loading-screen";

export default function Loading() {
  return (
    <LoadingScreen>
      <BatchHeaderOutline />
      <ArchiveSkeleton />
    </LoadingScreen>
  );
}
