// Where a photograph's action row stands, and so how its buttons look: on the photograph's own page, in the dark viewer, or under a
// whole photograph in a list, where they have no box round them.
export type ActionTone = "page" | "viewer" | "card";

export const actionVariant = { page: "outline", viewer: "viewer", card: "ghost" } as const satisfies Record<ActionTone, string>;
