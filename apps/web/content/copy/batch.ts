export const batch = {
  title: (year: number) => `Batch ${year}`,
  closed: (year: number) => `Photographs from Batch ${year} are visible to vouched alumni.`,
  open: "Sign in, add your school number, then add photographs.",
  signIn: "Sign in to view this batch",
} as const;
