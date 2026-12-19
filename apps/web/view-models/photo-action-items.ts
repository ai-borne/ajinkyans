export type PhotoActionId = "like" | "share" | "report";

// Which actions the row under a photograph holds, in order. A held photograph has none. A member never reports their
// own photograph (the database refuses it too), so their own shows Like and Share only.
export function photoActionItems(input: { held: boolean; own: boolean }): PhotoActionId[] {
  if (input.held) return [];
  return input.own ? ["like", "share"] : ["like", "share", "report"];
}
