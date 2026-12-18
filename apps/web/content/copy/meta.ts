export const meta = {
  title: "Ajinkyans",
  description: "A private alumni archive of Sainik School Satara. Photographs stay off search engines.",
  social: "A private alumni archive of Sainik School Satara.",
  imageAlt: "Ajinkyans, a private alumni archive of Sainik School Satara.",
  batch: (year: string) => `Batch ${year}`,
  batchSocial: (year: string) => `Ajinkyans · Batch ${year}`,
  batchDescription: (year: string) => `Reunion photographs for the ${year} batch of Sainik School Satara.`,
  photo: "Photograph",
} as const;
