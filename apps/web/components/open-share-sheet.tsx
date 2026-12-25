import type { useShareSheet } from "@/view-models/use-share-sheet";
import { ShareSheet } from "./share-sheet";

// The Share sheet as its view-model has it, whichever button opened it.
export function OpenShareSheet({ share }: { share: ReturnType<typeof useShareSheet> }) {
  return (
    <ShareSheet
      open={share.sheet.open}
      onClose={share.sheet.close}
      dialogRef={share.sheet.dialogRef}
      title={share.title}
      options={share.options}
      message={share.message}
      fallbackUrl={share.fallbackUrl}
      onChoose={(id) => void share.choose(id)}
    />
  );
}
