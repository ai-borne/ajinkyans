import { copy } from "@/content/copy";
import type { useUploadCheck } from "@/view-models/use-upload-check";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

type Check = Pick<ReturnType<typeof useUploadCheck>, "failed" | "round" | "onToken" | "onAgain">;

// The check that a person is there, at the top of the upload sheet, for a member who has added a great many photographs. It is drawn
// nowhere else. It comes before the other controls, so the Tab key reaches it whichever of them are switched off.
export function UploadCheck({ check, siteKey }: { check: Check; siteKey: string }) {
  return (
    <div className="grid gap-grid-1">
      <p className="text-base text-text">{copy.upload.check}</p>
      <TurnstileField key={check.round} siteKey={siteKey} action="upload" onToken={check.onToken} wanted />
      {check.failed ? (
        <>
          <p role="alert" className="text-base text-error">
            {copy.upload.checkFailed}
          </p>
          <Button type="button" variant="outline" className="w-full sm:w-fit" onClick={check.onAgain}>
            {copy.upload.checkAgain}
          </Button>
        </>
      ) : null}
    </div>
  );
}
