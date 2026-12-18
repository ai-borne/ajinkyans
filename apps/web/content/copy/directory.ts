export const directory = {
  title: "Waiting to be recognised",
  lede: "Confirm a school number only if you know that Ajinkyan.",
  schoolNumber: "School number",
  loading: "Loading…",
  empty: "No one is waiting on a vouch.",
  span: (schoolNumber: string, joining: number | null, passout: number) =>
    joining == null
      ? `School No. ${schoolNumber} · ${passout}`
      : `School No. ${schoolNumber} · ${joining}–${passout}`,
  vouch: (schoolNumber: string) => `I know School No. ${schoolNumber}`,
  confirmed: (schoolNumber: string) => `You confirmed School No. ${schoolNumber}`,
  failed: "Vouch failed",
} as const;
