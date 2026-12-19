import { copy } from "@/content/copy";
import { uploadBatchPrefill } from "./upload-batch";
import { uploadEntryHref } from "./upload-entry";

export type ArchiveFilterFields = {
  batch: string;
  decade: string;
  house: string;
  occasion: string;
  schoolNumber: string;
};

export type ArchivePresentation = {
  mode: "invite" | "filtered-empty" | "browse";
  showFilters: boolean;
  showFamilyLink: boolean;
  moreOpen: boolean;
  initialBatch: number | null;
  empty: string | null;
  invite: string | null;
  addLabel: string | null;
  uploadHref: string;
};

/** The viewer's pass-out year, or null when it falls outside the batch bounds. */
export function archiveBatchYear(passoutYear: number | null, now = new Date()): number | null {
  return uploadBatchPrefill(passoutYear == null ? null : String(passoutYear), now);
}

export function archiveFiltersActive(fields: ArchiveFilterFields): boolean {
  return (
    fields.batch !== "" ||
    fields.decade !== "" ||
    fields.house !== "" ||
    fields.occasion !== "" ||
    fields.schoolNumber !== ""
  );
}

export function archivePresentation(
  input: {
    photoCount: number;
    passoutYear: number | null;
    filtersActive: boolean;
    moreOpen: boolean;
  },
  now = new Date(),
): ArchivePresentation {
  const initialBatch = archiveBatchYear(input.passoutYear, now);
  const uploadHref = uploadEntryHref(initialBatch, now);
  if (input.photoCount === 0 && !input.filtersActive) {
    return {
      mode: "invite",
      showFilters: false,
      showFamilyLink: false,
      moreOpen: false,
      initialBatch,
      empty: null,
      invite: copy.archive.invite,
      addLabel: copy.profile.addPhotograph,
      uploadHref,
    };
  }
  if (input.photoCount === 0) {
    return {
      mode: "filtered-empty",
      showFilters: true,
      showFamilyLink: true,
      moreOpen: input.moreOpen,
      initialBatch,
      empty: copy.archive.empty,
      invite: null,
      addLabel: null,
      uploadHref,
    };
  }
  return {
    mode: "browse",
    showFilters: true,
    showFamilyLink: true,
    moreOpen: input.moreOpen,
    initialBatch,
    empty: null,
    invite: null,
    addLabel: null,
    uploadHref,
  };
}
