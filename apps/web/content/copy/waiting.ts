export const waiting = {
  title: "Waiting for a vouch",
  body: (schoolNumber: string) =>
    `School No. ${schoolNumber} is not in the archive yet. One verified Ajinkyan has to confirm they know you. Until then the photographs stay closed.`,
} as const;
