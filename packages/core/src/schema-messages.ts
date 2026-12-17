// Every sentence a schema can show a person. Schemas use these, so the wording never depends on the zod version.
export const schemaMessages = {
  schoolNumber: "School number must be 1 to 6 digits",
  usernameShort: "Username must be at least 2 characters",
  usernameLong: "Username must be at most 40 characters",
  usernameChars: "Use letters, numbers, spaces, apostrophes, periods, or hyphens",
  yearInvalid: "Enter a year",
  yearWhole: "Enter a whole year",
  yearMin: (min: number) => `Year must be ${min} or later`,
  yearMax: (max: number) => `Year must be ${max} or earlier`,
  joiningAfterPassout: "Joining year must be on or before pass-out year",
  textTooLong: (max: number) => `Use ${max} characters or fewer`,
  tooManyTags: (max: number) => `Add at most ${max} school numbers`,
  chooseFromList: "Choose one of the listed options",
  cursor: "cursor",
} as const;
