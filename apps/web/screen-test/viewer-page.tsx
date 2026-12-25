import type { ComponentProps, ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { ArchiveLightbox } from "@/components/archive-lightbox";
import { copy } from "@/content/copy";
import { useLightbox } from "@/view-models/use-lightbox";
import { cardDetails, photoDetailRows } from "@/view-models/photo-details";
import type { ViewerPhoto } from "@/view-models/viewer-photo";
import { photoCard } from "./photo-card";

// A page with three tiles and the real viewer state, so the viewer and its details sheet are tested the way they are used.
export const viewerIds = ["id-a", "id-b", "id-c"];
const address = (index: number, copy: string) => `/api/v1/photos/${viewerIds[index]}/image/${copy}?v=1`;
export const viewerUrl = (index: number) => address(index, "display");
export const viewerThumb = (index: number) => address(index, "thumb");
export const viewerFullSize = (index: number) => address(index, "master");
export const viewerCards = viewerIds.map((id, n) =>
  photoCard(id, { capture_on: `199${n + 7}-06-21`, capture_year: 1997 + n, tagged_usernames: ["Vikram", "Asha"], uploader_username: "Meera" }),
);
const nothing = { thumb: null, display: null, fullSize: null };

type Given = Partial<Pick<ComponentProps<typeof ArchiveLightbox>, "actions" | "actionRow" | "onLike" | "byline" | "caption" | "withReport" | "edges" | "place">>;

export function ViewerPage({ available = true, ...given }: Given & { available?: boolean; actionRow?: ReactNode }) {
  const lightbox = useLightbox(viewerIds);
  const index = lightbox.index;
  const photo = (at: number): ViewerPhoto | null =>
    viewerIds[at] === undefined
      ? null
      : {
          id: viewerIds[at],
          alt: `Photograph ${at + 1}`,
          size: { width: 1600, height: 1200 },
          ...(available ? { thumb: viewerThumb(at), display: viewerUrl(at), fullSize: viewerFullSize(at) } : nothing),
        };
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
          photo={photo(index)!}
          previous={photo(index - 1)}
          next={photo(index + 1)}
          place={{ position: index + 1, count: viewerIds.length }}
          byline="Meera · 1998"
          caption={null}
          details={photoDetailRows(cardDetails(viewerCards[index]!))}
          detailHref={`/photo/${viewerIds[index]}`}
          onClose={lightbox.close}
          onPrevious={lightbox.previous}
          onNext={lightbox.next}
          {...given}
        />
      ) : null}
    </>
  );
}

export const shown = () => screen.getByRole("img", { name: /Photograph/ });
/** The space the photographs are in, which the fingers touch. */
export const stage = () => document.querySelector<HTMLElement>("[data-viewer-stage]")!;
/** The open photograph with its zoom, and how far it has been carried sideways. */
export const zoomed = () => shown().parentElement!.style.transform;
export const carried = () => shown().closest<HTMLElement>("[data-viewer-photo]")!.style.transform;
export const viewerDialog = () => document.querySelector<HTMLElement>("[role=dialog][data-controls]")!;

/** Puts back what a viewer test changes: the history entry and the page's scrolling. */
export function freshPage() {
  window.history.replaceState(null, "");
  document.body.style.overflow = "";
}

export async function openFirst(props: ComponentProps<typeof ViewerPage> = {}) {
  const user = userEvent.setup();
  const view = render(<ViewerPage {...props} />);
  await user.click(screen.getByRole("button", { name: "Tile 1" }));
  return { user, ...view };
}

/** Opens the open photograph's details the one way there is, from the viewer's menu, and gives their sheet. */
export async function openDetails(user: UserEvent) {
  await user.click(screen.getByRole("button", { name: copy.photo.more }));
  await user.click(screen.getByRole("menuitem", { name: copy.photo.details }));
  return screen.getByRole("dialog", { name: copy.photo.details });
}

type Spot = readonly [x: number, y: number];
const finger = (id: number, [clientX, clientY]: Spot, timeStamp?: number) => ({ pointerId: id, pointerType: "touch", clientX, clientY, timeStamp });

/** Fingers on the photograph. Each is known by its number, from 1. */
export const fingers = {
  down: (at: Spot, id = 1) => fireEvent.pointerDown(stage(), finger(id, at)),
  move: (to: Spot, id = 1) => fireEvent.pointerMove(stage(), finger(id, to)),
  up: (at: Spot, id = 1) => fireEvent.pointerUp(stage(), finger(id, at)),
  tap(at: Spot = [120, 120]) {
    this.down(at);
    this.up(at);
  },
  /** From one spot to another in one long pull, which is a swipe and not a flick. */
  swipe(from: Spot, to: Spot) {
    this.down(from);
    this.move(to);
    this.up(to);
  },
  /** Two fingers, the first held still at 100, 100 and the second beside it going from one distance to another. */
  pinch(from: number, to: number) {
    this.down([100, 100], 1);
    this.down([100 + from, 100], 2);
    this.move([100 + to, 100], 2);
    this.up([100 + to, 100], 2);
    this.up([100, 100], 1);
  },
};
