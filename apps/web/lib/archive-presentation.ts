import { OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { toPhotoFilters } from "./archive-filters";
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
  showShare: boolean;
  empty: string | null;
  invite: string | null;
  addLabel: string | null;
  // The way out of filters that match nothing.
  clearLabel: string | null;
  uploadHref: string;
};

/** The viewer's pass-out year, or null when it falls outside the batch bounds. */
export function archiveBatchYear(passoutYear: number | null, now = new Date()): number | null {
  return uploadBatchPrefill(passoutYear == null ? null : String(passoutYear), now);
}

/** How many of the Filter sheet's own choices are on. The batch a page is fixed to is not one of them. */
export function sheetFilterCount(fields: ArchiveFilterFields): number {
  return filterChips(fields).length;
}

/** One filter that is on, in words. */
export type FilterChip = { field: Exclude<keyof ArchiveFilterFields, "batch">; label: string };

/** The Filter sheet's choices that are on, in the sheet's order. A school number counts once it is whole: until then nothing is filtered by it. */
export function filterChips(fields: ArchiveFilterFields): FilterChip[] {
  const { decade, house, occasion, schoolNumber } = toPhotoFilters({ ...fields, cursor: null });
  const named = (options: readonly { value: string; label: string }[], chosen: string | null | undefined) => options.find(({ value }) => value === chosen)?.label;
  const labels: [FilterChip["field"], string | null | undefined][] = [
    ["decade", decade == null ? null : copy.archive.decadeName(decade)],
    ["house", named(PHOTO_HOUSES, house)],
    ["occasion", named(OCCASIONS, occasion)],
    ["schoolNumber", schoolNumber && copy.archive.schoolNumberName(schoolNumber)],
  ];
  return labels.flatMap(([field, label]) => (label ? [{ field, label }] : []));
}

export function archivePresentation(
  input: {
    photoCount: number;
    passoutYear: number | null;
    // The batch the page is fixed to, or null for the Feed.
    batchYear: number | null;
    // The Filter sheet's choices only: a batch page with none of them on is not a filter to clear.
    filtersActive: boolean;
  },
  now = new Date(),
): ArchivePresentation {
  const uploadHref = uploadEntryHref(input.batchYear ?? archiveBatchYear(input.passoutYear, now), now);
  if (input.photoCount === 0 && !input.filtersActive) {
    return {
      mode: "invite",
      showFilters: false,
      showShare: false,
      empty: null,
      invite: input.batchYear == null ? copy.archive.invite : copy.archive.batchInvite(input.batchYear),
      addLabel: copy.profile.addPhotograph,
      clearLabel: null,
      uploadHref,
    };
  }
  if (input.photoCount === 0) {
    return {
      mode: "filtered-empty",
      showFilters: true,
      showShare: true,
      empty: copy.archive.empty,
      invite: null,
      addLabel: null,
      clearLabel: copy.archive.clearFilters,
      uploadHref,
    };
  }
  return {
    mode: "browse",
    showFilters: true,
    showShare: true,
    empty: null,
    invite: null,
    addLabel: null,
    clearLabel: null,
    uploadHref,
  };
}
