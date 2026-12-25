"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import type { PostCardModel, PostSlide, PostWords } from "@/view-models/post-card";
import { usePostTrack } from "@/view-models/use-post-track";
import { PhotoPicture } from "./photo-picture";
import { placeholderClass } from "./placeholder-class";

const step =
  "absolute inset-y-0 hidden min-w-touch items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus pointer-fine:flex";
const badge = "rounded-full border border-border-subtle bg-surface-raised text-text";

// One post: who and what, its photographs side by side in one box, then its words, once, and what can be done with the photograph
// on the screen. The box has the first photograph's shape from the start and is never taller than a screen has room for, so nothing
// moves as the member swipes: a photograph of another shape is shown whole, with soft colour around it.
export function PostCard({
  post,
  first = false,
  wordsFor,
  altFor,
  actionsFor,
  onOpen,
  onReach,
}: {
  post: PostCardModel;
  // Among the first posts the member sees. Only its first photograph is in sight: the others are beside it.
  first?: boolean;
  wordsFor: (photo: PhotoCard | null) => PostWords;
  altFor: (photo: PhotoCard) => string;
  actionsFor?: (photo: PhotoCard) => ReactNode;
  onOpen: (photoId: string) => void;
  // The member has gone past the first photograph.
  onReach: () => void;
}) {
  const { slides, size } = post;
  const count = slides.length;
  const { track, at, onScroll, previous, next } = usePostTrack(count, onReach);
  const current = slides[at] ?? null;
  const words = wordsFor(current?.photo ?? null);
  return (
    <li className="grid gap-grid-1">
      {words.header || words.detail ? <PostHeader words={words} /> : null}
      <div className="relative bleed-x">
        <div
          ref={track}
          onScroll={onScroll}
          role={count > 1 ? "group" : undefined}
          aria-label={count > 1 ? copy.post.photographs(count) : undefined}
          style={{ aspectRatio: `${size.width} / ${size.height}` }}
          className="post-track max-h-whole-photo w-full"
        >
          {slides.map((slide, index) =>
            slide ? (
              <Slide
                key={slide.id}
                slide={slide}
                first={first && index === 0}
                alt={altFor(slide.photo)}
                place={count > 1 ? copy.post.place(index + 1, count) : null}
                onOpen={onOpen}
              />
            ) : (
              <span key={index} data-slide-to-come="" className={cn("block", placeholderClass["placeholder-1"])} />
            ),
          )}
        </div>
        {count > 1 ? (
          <>
            <p className={cn(badge, "pointer-events-none absolute top-grid-1 right-grid-1 px-grid-1 text-small")}>{copy.post.place(at + 1, count)}</p>
            {at > 0 ? (
              <button type="button" aria-label={copy.archive.previous} onClick={previous} className={cn(step, "left-0")}>
                <ChevronLeft aria-hidden="true" className={cn(badge, "size-8 shrink-0")} />
              </button>
            ) : null}
            {at < count - 1 ? (
              <button type="button" aria-label={copy.archive.next} onClick={next} className={cn(step, "right-0")}>
                <ChevronRight aria-hidden="true" className={cn(badge, "size-8 shrink-0")} />
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      {count > 1 ? <Dots at={at} count={count} /> : null}
      {words.caption ? <p className="wrap-anywhere text-text">{words.caption}</p> : null}
      {words.tagged ? <p className="wrap-anywhere text-text-muted">{words.tagged}</p> : null}
      {current?.held ? <p className="text-text-muted">{copy.archive.waitingForReview}</p> : null}
      {actionsFor ? <div className="min-h-touch">{current ? actionsFor(current.photo) : null}</div> : null}
    </li>
  );
}

function PostHeader({ words }: { words: PostWords }) {
  return (
    <div className="flex items-center gap-grid-1">
      {words.avatar ? (
        <span
          aria-hidden="true"
          className={cn("inline-flex size-avatar shrink-0 items-center justify-center rounded-full text-small font-medium text-text", placeholderClass[words.avatar.tone])}
        >
          {words.avatar.initials}
        </span>
      ) : null}
      <div className="min-w-0">
        {words.header ? <p className="wrap-anywhere font-medium text-text">{words.header}</p> : null}
        {words.detail ? <p className="wrap-anywhere text-text-muted">{words.detail}</p> : null}
      </div>
    </div>
  );
}

function Slide({ slide, first, alt, place, onOpen }: { slide: PostSlide; first: boolean; alt: string; place: string | null; onOpen: (photoId: string) => void }) {
  const { id, url, size, placeholder } = slide;
  return (
    <button
      type="button"
      data-photo-id={id}
      onClick={() => onOpen(id)}
      aria-label={place ? copy.post.named([alt, place]) : url ? undefined : alt}
      className="block clear-of-photo-bar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
    >
      <PhotoPicture url={url} size={size} placeholder={placeholder} alt={alt} first={first} fit="contain" />
    </button>
  );
}

// Where the member has got to, for the eye only: the words over the picture say the same.
function Dots({ at, count }: { at: number; count: number }) {
  return (
    <div aria-hidden="true" data-post-dots="" className="flex flex-wrap justify-center gap-1">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} data-on={index === at ? "" : undefined} className={cn("size-2 rounded-full", index === at ? "bg-action" : "bg-border")} />
      ))}
    </div>
  );
}
