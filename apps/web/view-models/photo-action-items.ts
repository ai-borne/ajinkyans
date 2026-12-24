export type PhotoActionId = "like" | "share" | "report";

// Which actions the row under a photograph holds, in order. A held photograph has none. A member never reports their
// own photograph (the database refuses it too), so their own shows Like and Share only. So does a photograph in the list, where
// there is one row after another: its Report is one tap away, in the viewer.
export function photoActionItems(input: { held: boolean; own: boolean; inList?: boolean }): PhotoActionId[] {
  if (input.held) return [];
  return input.own || input.inList ? ["like", "share"] : ["like", "share", "report"];
}
