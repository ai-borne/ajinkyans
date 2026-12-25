import type { PhotoSource } from "./photo-source";
import { UPLOAD_ACCEPT } from "./upload-accept";

/** The browser's file chooser. It opens through a file field that is on the page, out of sight, for as long as the chooser is open. */
export function webPhotoSource(page: () => Document = () => document): PhotoSource {
  // Ends the request before this one. Older browsers do not say when a chooser is closed, so it may still be waiting.
  let endLast = () => undefined as void;
  return {
    choose(limit) {
      endLast();
      const field = page().createElement("input");
      field.type = "file";
      field.accept = UPLOAD_ACCEPT;
      field.multiple = limit > 1;
      field.className = "sr-only";
      field.tabIndex = -1;
      field.setAttribute("aria-hidden", "true");
      return new Promise((resolve) => {
        const end = (files: File[]) => {
          field.remove();
          resolve(files);
        };
        endLast = () => end([]);
        field.addEventListener("change", () => end([...(field.files ?? [])]));
        field.addEventListener("cancel", () => end([]));
        page().body.appendChild(field);
        field.click();
      });
    },
  };
}
