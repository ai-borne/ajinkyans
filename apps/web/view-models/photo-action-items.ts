export type PhotoActionId = "like" | "share" | "report";

/** A member never reports their own photograph (the database refuses it too), nor one that is held, which only they can see. */
export const mayReport = ({ held, own }: { held: boolean; own: boolean }): boolean => !held && !own;

// Which actions the row under a photograph holds, in order. A held photograph has none. Report is in the row only on the
// photograph's own page: the viewer has it in its menu, and a photograph in the list has it one tap away, in the viewer.
export function photoActionItems(input: { held: boolean; own: boolean; reportElsewhere?: boolean }): PhotoActionId[] {
  if (input.held) return [];
  return input.reportElsewhere || !mayReport(input) ? ["like", "share"] : ["like", "share", "report"];
}
