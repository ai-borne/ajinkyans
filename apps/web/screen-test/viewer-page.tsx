import type { ComponentProps, ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ArchiveLightbox } from "@/components/archive-lightbox";
import { useLightbox } from "@/view-models/use-lightbox";
import { cardDetails, photoDetailRows } from "@/view-models/photo-details";
import { photoCard } from "./photo-card";

// A page with three tiles and the real viewer state, so the viewer and its details sheet are tested the way they are used.
export const viewerIds = ["id-a", "id-b", "id-c"];
export const viewerUrl = (index: number) => `/api/v1/photos/${viewerIds[index]}/image/display?v=1`;
export const viewerCards = viewerIds.map((id, n) =>
  photoCard(id, { capture_on: `199${n + 7}-06-21`, capture_year: 1997 + n, tagged_usernames: ["Vikram", "Asha"], uploader_username: "Meera" }),
);

export function ViewerPage({
  available = true,
  actions,
  actionRow,
  onLike,
}: {
  available?: boolean;
  actions?: ReactNode;
  actionRow?: ReactNode;
  onLike?: () => void;
}) {
  const lightbox = useLightbox({ ids: viewerIds, urlAt: viewerUrl });
  const index = lightbox.index;
  return (
    <>
      <ul>
        {viewerIds.map((id, position) => (
          <li key={id}>
            <button type="button" data-photo-id={id} onClick={() => lightbox.open(id)}>
              {`Tile ${position + 1}`}
            </button>
          </li>
        ))}
      </ul>
      {index != null ? (
        <ArchiveLightbox
          photoId={viewerIds[index]!}
          alt={`Photograph ${index + 1}`}
          url={available ? viewerUrl(index) : null}
          details={photoDetailRows(cardDetails(viewerCards[index]!))}
          actions={actions}
          actionRow={actionRow}
          onLike={onLike}
          detailHref={`/photo/${viewerIds[index]}`}
          hasPrevious={lightbox.hasPrevious}
          hasNext={lightbox.hasNext}
          onClose={lightbox.close}
          onPrevious={lightbox.previous}
          onNext={lightbox.next}
        />
      ) : null}
    </>
  );
}

export const shown = () => screen.getByRole("img", { name: /Photograph/ });

/** Puts back what a viewer test changes: the history entry, the page's scrolling, and pictures fetched ahead of time. */
export function freshPage() {
  window.history.replaceState(null, "");
  document.body.style.overflow = "";
  vi.stubGlobal("Image", class { decoding = ""; src = ""; });
}

export async function openFirst(props: ComponentProps<typeof ViewerPage> = {}) {
  const user = userEvent.setup();
  const view = render(<ViewerPage {...props} />);
  await user.click(screen.getByRole("button", { name: "Tile 1" }));
  return { user, ...view };
}
