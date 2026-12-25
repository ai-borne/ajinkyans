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
  title: "You still remember your school number…",
  line: "Free and private archive.",
  // In this page's footer alone, where every other public page has DISCLAIMER.
  notice: "An alumni-built archive.",
  finish: "Add your school number",
} as const;
