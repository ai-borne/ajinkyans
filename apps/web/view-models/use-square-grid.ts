"use client";

import { useMemo } from "react";
import { squareGrid } from "@/lib/square-grid";
import { useElementWidth } from "./use-element-width";

/** Give `attach` to the element the grid fills. The grid comes back for that element's width, kept up to date. */
export function useSquareGrid(count: number) {
  const { attach, width } = useElementWidth<HTMLDivElement>();
  const grid = useMemo(() => squareGrid(count, width), [count, width]);
  return { attach, grid };
}
