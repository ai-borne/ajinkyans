/**
 * Holding the page behind a sheet or the photo viewer still. Several can hold it at once, such as a photograph's details over the
 * viewer, and they can let go in any order: a link in the details takes both away together, the viewer first. So the holds are counted
 * here, and the page scrolls again when the last one lets go. The web version is here; an app's own screens hold themselves still.
 */
export function pageHolder(page: () => { overflow: string }) {
  let holds = 0;
  let before = "";

  /** Holds the page still, and gives what lets go of it again. */
  return function holdPage(): () => void {
    if (holds === 0) {
      before = page().overflow;
      page().overflow = "hidden";
    }
    holds += 1;
    let holding = true;
    return () => {
      if (!holding) return;
      holding = false;
      holds -= 1;
      if (holds === 0) page().overflow = before;
    };
  };
}

export const holdPage = pageHolder(() => document.body.style);
