import { BackToFeed } from "@/components/back-to-feed";
import { LoadingScreen } from "@/components/loading-screen";
import { SoftLines } from "@/components/soft-lines";
import { copy } from "@/content/copy";

export default function Loading() {
  return (
    <LoadingScreen>
      <BackToFeed />
      <SoftLines words={copy.photo.loading} shape="photograph" />
    </LoadingScreen>
  );
}
