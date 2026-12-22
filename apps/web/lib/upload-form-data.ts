import { CAPTURE_DAY_FIELD, PHOTO_IMAGE_VARIANTS, type PhotoCopies } from "@ajinkyans/core";

export type UploadDetails = {
  batchYear: string;
  house: string;
  occasion: string;
  occasionNote: string;
  schoolNumbers: string;
};

// The form one photograph is sent as: its three copies, never the original file.
export function uploadFormData(input: {
  name: string;
  photo: { copies: PhotoCopies<Blob>; captureDay: string | null };
  details: UploadDetails;
  uploadKey: string;
  token: string;
}): FormData {
  const form = new FormData();
  for (const variant of PHOTO_IMAGE_VARIANTS) form.set(variant, input.photo.copies[variant], input.name);
  if (input.photo.captureDay) form.set(CAPTURE_DAY_FIELD, input.photo.captureDay);
  for (const [name, value] of Object.entries(input.details)) form.set(name, value);
  form.set("uploadKey", input.uploadKey);
  form.set("turnstileToken", input.token);
  return form;
}
