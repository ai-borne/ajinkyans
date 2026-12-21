import { MAX_UPLOAD_BYTES, UPLOAD_BURST_LIMIT, UPLOAD_BURST_WINDOW_MINUTES } from "@ajinkyans/core";
import { megabytes } from "@/lib/megabytes";
import { settings } from "./copy/settings.ts";

const uploadLimit = megabytes(MAX_UPLOAD_BYTES);

export const apiErrors = {
  uploadCheckFailed: "Upload check failed",
  burst: `That is ${UPLOAD_BURST_LIMIT} photographs in ${UPLOAD_BURST_WINDOW_MINUTES} minutes. Wait and try the rest.`,
  saveFailed: "Could not save that photograph",
  badUploadKey: "Could not tell which photograph this is. Reload the page and try again",
  vouchRequired: "A vouch is required before uploading",
  choosePhoto: "Choose a photograph",
  tooLarge: `Photographs must be ${uploadLimit} MB or smaller`,
  badImage: `Use a JPEG, PNG, or WebP photograph under ${uploadLimit} MB`,
  checkDetails: "Check the photograph details",
  unreadable: "Could not read that photograph",
  storage: "Photo storage is not configured",
  vouchCheckFailed: "Vouch check failed",
  vouchClosed: "Vouching is turned off",
  choosePerson: "Choose a person to vouch for",
  saltMissing: "IP hash salt is not configured",
  badSchoolNumbers: "Enter school numbers as digits",
  cannotRemove: "You cannot remove this photograph",
  cannotAllow: "You cannot allow this photograph",
  notFound: "Not found",
  badPhotoRequest: "Choose photographs from the archive",
  imageFailed: "Could not load that photograph",
  notFounder: "Not a founder",
  serviceRole: "Service role is not configured",
  forbidden: "Forbidden",
  glanceDenied: "That link is not current.",
  glanceLimited: "Too many attempts. Wait and try the link again.",
  glanceUnavailable: "The family link is not available.",
  shareInvalid: "Choose a batch to share",
  shareUnavailable: "Family links are not available right now.",
  // Deleting an account (Phase 15). Each says what happened to the member's files and account, and never more.
  accountCheckFailed: "The check did not pass. Please try again.",
  wrongSchoolNumber: "That is not your school number.",
  lastAdmin: settings.deleteAccount.lastAdmin,
  accountUnchanged: "Your account could not be deleted just now. Nothing was removed. Please try again.",
  storageKept: "Your photographs could not all be deleted from storage, so your account was kept. Please try again.",
  accountNotDeleted: "Your photographs were deleted, but your account was not. Please try again.",
  // A later round of deleting stopped before storage was asked: earlier rounds already deleted some photographs' files.
  deletionStopped: settings.deleteAccount.stopped,
} as const;
