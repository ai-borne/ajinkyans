export const admin = {
  title: "Batch captains",
  lede: "One captain for each pass-out year. They can remove photographs from that batch.",
  schoolNumber: "School number",
  passout: "Pass-out year",
  appoint: "Appoint captain",
  invalid: "Enter a school number and a pass-out year",
  missing: "No vouched profile has that school number",
  failed: "Could not appoint a captain",
  appointed: (year: number) => `Batch ${year} captain appointed`,
  row: (year: number, profileId: string) => `Batch ${year}: profile ${profileId}`,
} as const;
