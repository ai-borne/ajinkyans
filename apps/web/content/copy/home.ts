export const home = {
  // Phase 0's fort drawing at the top of the page (own work, inlined so its colours follow the theme).
  art: {
    title: "Ajinkyatara fort on its hill",
    description:
      "An illustration of a flat-topped hill with a fort wall, three bastions and a gateway along its crest, a flag, and a low sun.",
  },
  // The real figures from public_counts(), never anything else (lib/public-counts-guard.test.ts).
  counts: (alumni: number, batches: number) =>
    `${alumni === 1 ? "1 alumnus" : `${alumni} alumni`} from ${batches === 1 ? "1 batch" : `${batches} batches`} ${alumni === 1 ? "has" : "have"} joined.`,
  eyebrow: "Sainik School Satara alumni",
  title: "The archive of Ajinkyans",
  lines: ["Photographs of Sainik School Satara, kept by its alumni.", "It is free and private. The school does not run it."],
  need: {
    title: "What you will need",
    items: ["A Google account", "Your school number", "The year you passed out"],
    // Only while vouching is on.
    vouch: "One verified alumnus to confirm your school number",
  },
  finish: "Add your school number",
} as const;
