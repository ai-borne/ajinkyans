"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { copy } from "@/content/copy";
import { ArchiveCaption } from "./archive-caption";
import { Button } from "./ui/button";

export function ArchiveLightbox({
  alt,
  url,
  lines,
  detailHref,
  hasPrevious,
  hasNext,
  onClose,
  onPrevious,
  onNext,
}: {
  alt: string;
  url: string | null;
  lines: readonly string[];
  detailHref: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    return () => {
      returnTo.current?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 grid content-center bg-ink-900/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 mx-auto grid w-full max-w-5xl gap-4 rounded-lg bg-cream-50 p-4 outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        {url ? (
          <img src={url} alt={alt} className="max-h-[70vh] w-full rounded-md bg-cream-100 object-contain" />
        ) : (
          <p className="bg-cream-100 p-4 text-base">{copy.photo.unavailable}</p>
        )}
        <ArchiveCaption lines={lines} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onPrevious} disabled={!hasPrevious}>
            {copy.archive.previous}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={onNext} disabled={!hasNext}>
            {copy.archive.next}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
            {copy.archive.close}
          </Button>
          {detailHref ? (
            <Button variant="outline" className="min-h-11" asChild>
              <Link href={detailHref}>{copy.archive.open}</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
