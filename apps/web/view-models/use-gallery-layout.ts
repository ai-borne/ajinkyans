"use client";

import { useMemo } from "react";
import { laidOutTiles, type LaidOutTile, type TileGroup } from "./archive-tiles";
import { useElementWidth } from "./use-element-width";

export type LaidOutGroup = { year: number | null; tiles: LaidOutTile[] };

/** Give `attach` to the element the gallery sits in. Each year's tiles come back with the box the layout reserved for them. */
export function useGalleryLayout(groups: readonly TileGroup[]) {
  const { attach, width } = useElementWidth<HTMLDivElement>();
  const laidOut = useMemo<LaidOutGroup[]>(
    () => groups.map((group) => ({ year: group.year, tiles: laidOutTiles(group.tiles, width) })),
    [groups, width],
  );
  return { attach, groups: laidOut };
}
