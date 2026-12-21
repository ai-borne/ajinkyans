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
  lede: "A school-number index of photographs from the houses, parades, and batches of Sainik School Satara. Browsing and uploading stay free. Outsiders stay out until one verified alumnus recognises your school number.",
  lines: [
    "Ajinkyans is a private photograph archive built by alumni of Sainik School Satara.",
    "It is free. The school does not run it.",
    "There are no photographs yet. The ones on your phone are how it starts.",
    "You will need your school number and the year you passed out.",
  ],
  finish: "Add your school number",
  points: [
    { title: "Peer vouch", body: "A new member waits until one verified Ajinkyan confirms their school number." },
    { title: "Batch years", body: "Every pass-out year has a stable address, ready for a reunion." },
    { title: "Private photographs", body: "Pictures are stripped of location data and are not offered to search engines." },
  ],
} as const;
