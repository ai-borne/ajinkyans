import { LoadingScreen } from "@/components/loading-screen";
import { PhotoPageTop } from "@/components/photo-page-top";
import { SoftLines } from "@/components/soft-lines";
import { copy } from "@/content/copy";

export default function Loading() {
  return (
    <LoadingScreen>
      <PhotoPageTop />
      <SoftLines words={copy.photo.loading} shape="photograph" />
    </LoadingScreen>
  );
}
