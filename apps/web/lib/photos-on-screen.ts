// Every tile marks itself with its photograph's id.
const TILES = "[data-photo-id]";

/** The photographs that the member has in sight, a part of one too, in the order of the page. The web version is here; an app's own list knows it. */
export function photosOnScreen(): string[] {
  return [...document.querySelectorAll<HTMLElement>(TILES)]
    .filter((tile) => {
      const { top, bottom, left, right } = tile.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight && right > 0 && left < window.innerWidth;
    })
    .map((tile) => tile.dataset.photoId!);
}
