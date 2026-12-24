import { copy } from "@/content/copy";
import { photoFrameModel } from "@/view-models/photo-images";

export function PhotoFrame({
  id,
  alt,
  width,
  height,
  updatedAt,
}: {
  id: string;
  alt: string;
  width: number | null;
  height: number | null;
  // When the photograph's files last changed. It versions the picture's address.
  updatedAt: string | null;
}) {
  const frame = photoFrameModel({ id, width, height, updated_at: updatedAt });
  return (
    <figure className="grid gap-2">
      {frame.size ? (
        <img
          src={frame.src}
          alt={alt}
          width={frame.size.width}
          height={frame.size.height}
          decoding="async"
          className="h-auto w-full rounded-md bg-surface-sunken object-contain"
        />
      ) : (
        <img src={frame.src} alt={alt} decoding="async" className="aspect-[4/3] w-full rounded-md bg-surface-sunken object-contain" />
      )}
      <figcaption className="text-base">
        <a
          href={frame.original}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={copy.photo.originalLabel}
          className="touch-target text-accent underline"
        >
          {copy.photo.original}
        </a>
      </figcaption>
    </figure>
  );
}
