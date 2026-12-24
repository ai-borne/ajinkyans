import { UPLOAD_BURST_LIMIT, UPLOAD_BURST_WINDOW_MINUTES } from "@ajinkyans/core";
import { settings } from "./copy/settings.ts";

export const apiErrors = {
  uploadCheckFailed: "Upload check failed",
  burst: `That is ${UPLOAD_BURST_LIMIT} photographs in ${UPLOAD_BURST_WINDOW_MINUTES} minutes. Wait and try the rest.`,
  saveFailed: "Could not save that photograph",
  badUploadKey: "Could not tell which photograph this is. Reload the page and try again",
  vouchRequired: "A vouch is required before uploading",
  // The page makes the copies that are sent, so a member can only meet these three from a page that is out of date or broken.
  outdatedPage: "This page is out of date. Reload the page and try again",
  tooLarge: "That photograph arrived too large. Reload the page and try again",
  badImage: "That photograph did not arrive as it should. Reload the page and try again",
  checkDetails: "Check the photograph details",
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
  badFeedRequest: "Those filters are not ones the archive has",
  feedFailed: "Could not load the photographs",
  imageFailed: "Could not load that photograph",
  notFounder: "Not a founder",
  serviceRole: "Service role is not configured",
  forbidden: "Forbidden",
  familyLinkDenied: "That link is not current.",
  familyLinkLimited: "Too many attempts. Wait and try the link again.",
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
