import type { ReactNode } from "react";
import { PhotoLayoutProvider } from "@/components/photo-layout-provider";
import type { PhotoLayout } from "@/lib/photo-layout";

/** Draws a screen for a visitor who has already chosen how photographs are laid out. */
export const laidOut = (layout: PhotoLayout, screen: ReactNode) => <PhotoLayoutProvider first={layout}>{screen}</PhotoLayoutProvider>;
