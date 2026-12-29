import type { RemovableTag } from "@ajinkyans/core/client";

export type TaggedPeople = {
  /** The names that only stand there. */
  others: readonly string[];
  /** The ones with a remove button. */
  removable: readonly RemovableTag[];
};

/**
 * Who is tagged, as two lists: what this member may remove, and the rest. The photograph's own list says who is there. A tag it does not
 * have is offered nowhere, and one just taken off (`gone`) is left out until that list has been read again. Two members may have one name,
 * so each tag takes one of them.
 */
export function taggedPeople(tagged: readonly string[], removable: readonly RemovableTag[], gone: readonly RemovableTag[]): TaggedPeople {
  const others = [...tagged];
  const take = (name: string) => {
    const at = others.indexOf(name);
    if (at >= 0) others.splice(at, 1);
    return at >= 0;
  };
  const offered = removable.filter((tag) => !gone.some(({ id }) => id === tag.id) && take(tag.name));
  for (const { name } of gone) take(name);
  return { others, removable: offered };
}
