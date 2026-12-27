import { toast, type ExternalToast } from "sonner";
import { pageHeld } from "./page-hold";
import { steppingBack } from "./step-back";

/** How long a message about an upload stays: long enough to read it and to press one of its buttons. */
export const UPLOAD_NEWS_SHOWN_MS = 10_000;

const BOTTOM = "bottom-center";

/** Something is open over the page, and is not on its way out: a sheet closes as the member posts, and the upload may end just then. */
const covered = (): boolean => pageHeld() && !steppingBack();

/**
 * How a message about an upload looks, and where it comes: a slim bar (app/upload-message.css) at the bottom, because the new
 * photographs are at the top of the page. While the upload sheet or anything else is open over the page its buttons are at the
 * bottom, so then the message comes at the top with all other messages (components/providers.tsx).
 */
export const uploadMessage = (sheetOpen: boolean): Pick<ExternalToast, "unstyled" | "className" | "position"> => ({
  unstyled: true,
  className: "upload-message",
  ...(sheetOpen || covered() ? {} : { position: BOTTOM }),
});

/** Takes away the messages at the bottom, which only uploads have, before another page or a sheet puts its own buttons there. */
export function letUploadMessagesGo(): void {
  for (const message of toast.getToasts()) {
    if ("position" in message && message.position === BOTTOM) toast.dismiss(message.id);
  }
}
