"use client";

import { useState, type DragEvent } from "react";

function carriesFiles(event: DragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

// A drop anywhere else on the page. The browser would open the file and leave the form, so it is swallowed.
export const strayDrop = {
  onDragOver: (event: DragEvent<HTMLElement>) => event.preventDefault(),
  onDrop: (event: DragEvent<HTMLElement>) => event.preventDefault(),
};

// Drag and drop for the picker: whether files are being held over it, and what to do when they are let go.
// Dropped files go to the same `onFiles` as chosen ones, so they get the same checks and the same shrinking.
export function useDropZone({ onFiles, disabled }: { onFiles: (files: File[]) => void; disabled: boolean }) {
  const [dragging, setDragging] = useState(false);

  return {
    dragging,
    bind: {
      onDragEnter: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        if (!disabled && carriesFiles(event)) setDragging(true);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => event.preventDefault(),
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        // Moving over something inside the zone fires a leave on the zone. That is not leaving it.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        if (disabled) return;
        onFiles(Array.from(event.dataTransfer.files));
      },
    },
  };
}
