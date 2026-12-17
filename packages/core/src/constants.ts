export const SCHOOL_NUMBER_PATTERN = /^[0-9]{1,6}$/;

export const YEAR_MIN = 1961;
export const CAPTURE_YEAR_MIN = 1900;
export const YEAR_MAX_ABSOLUTE = 2100;

export const DAILY_TAG_EMAIL_LIMIT = 20;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_TAGS_PER_PHOTO = 20;
export const OCCASION_NOTE_MAX = 160;
export const PROFILE_TEXT_MAX = 80;
export const UPLOAD_BURST_LIMIT = 40;
export const UPLOAD_BURST_WINDOW_MINUTES = 10;
export const PHOTO_PAGE_SIZE = 24;
export const PHOTO_PAGE_MAX = 48;
export const SIGNED_URL_SECONDS = 20 * 60;
export const GLANCE_GUESS_LIMIT = 8;
export const GLANCE_GUESS_WINDOW_MS = 10 * 60 * 1000;

export const JUNIOR_HOUSES = [
  { value: "nehru", label: "Nehru" },
  { value: "shivaji", label: "Shivaji" },
] as const;

export const SENIOR_HOUSES = [
  { value: "karve", label: "Karve" },
  { value: "rana_pratap", label: "Rana Pratap" },
  { value: "tilak", label: "Tilak" },
  { value: "shastri", label: "Lal Bahadur Shastri" },
] as const;

export const PHOTO_HOUSES = [
  ...JUNIOR_HOUSES,
  ...SENIOR_HOUSES,
  { value: "savitribai_phule", label: "Savitribai Phule Girls' Hostel" },
] as const;

export const OCCASIONS = [
  { value: "passing_out", label: "Passing Out" },
  { value: "republic_day", label: "Republic Day" },
  { value: "independence_day", label: "Independence Day" },
  { value: "sports", label: "Sports" },
  { value: "ncc", label: "NCC" },
  { value: "founders_day", label: "Founders Day" },
  { value: "reunion", label: "Reunion" },
  { value: "mess", label: "Mess" },
  { value: "classroom", label: "Classroom" },
  { value: "trek", label: "Trek" },
  { value: "other", label: "Other" },
] as const;

export function yearMax(now = new Date()): number {
  return now.getUTCFullYear() + 1;
}

export function labelFor<T extends { value: string; label: string }>(
  options: readonly T[],
  value: string | null | undefined,
): string {
  if (!value) return "";
  return options.find((option) => option.value === value)?.label ?? value;
}
