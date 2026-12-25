import { CAPTURE_DAY_FIELD, PHOTO_IMAGE_VARIANTS, type PhotoCopies } from "@ajinkyans/core";
import type { PostFields } from "./upload-plan";

export type UploadDetails = {
  batchYear: string;
  house: string;
  occasion: string;
  occasionNote: string;
  schoolNumbers: string;
};

/** What the member typed into the form. The server checks every word of it. */
export function uploadDetailsFrom(data: FormData): UploadDetails {
  const typed = (name: keyof UploadDetails) => String(data.get(name) ?? "");
  return { batchYear: typed("batchYear"), house: typed("house"), occasion: typed("occasion"), occasionNote: typed("occasionNote"), schoolNumbers: typed("schoolNumbers") };
}

// The form one photograph is sent as: its three copies, never the original file.
export function uploadFormData(input: {
  name: string;
  photo: { copies: PhotoCopies<Blob>; captureDay: string | null };
  details: UploadDetails;
  uploadKey: string;
  post: PostFields;
  token: string;
}): FormData {
  const form = new FormData();
  for (const variant of PHOTO_IMAGE_VARIANTS) form.set(variant, input.photo.copies[variant], input.name);
  if (input.photo.captureDay) form.set(CAPTURE_DAY_FIELD, input.photo.captureDay);
  for (const [name, value] of Object.entries({ ...input.details, ...input.post })) form.set(name, value);
  form.set("uploadKey", input.uploadKey);
  form.set("turnstileToken", input.token);
  return form;
}
