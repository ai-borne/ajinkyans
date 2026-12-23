import { LoadingScreen } from "@/components/loading-screen";
import { SoftLines } from "@/components/soft-lines";
import { copy } from "@/content/copy";

export default function Loading() {
  return (
    <LoadingScreen title={copy.nav.settings}>
      <SoftLines words={copy.settings.loading} />
    </LoadingScreen>
  );
}
