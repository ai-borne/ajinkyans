/**
 * Holding the page behind a sheet or the photo viewer still. Several can hold it at once, such as a photograph's details over the
 * viewer, and they can let go in any order: a link in the details takes both away together, the viewer first. So the holds are counted
 * here, and the page scrolls again when the last one lets go. The web version is here; an app's own screens hold themselves still.
 */
export function pageHolder(page: () => { overflow: string }) {
  let holds = 0;
  let before = "";
  const listeners = new Set<() => void>();
  const waiting = new Set<() => void>();

  /** Holds the page still, and gives what lets go of it again. */
  function holdPage(): () => void {
    holds += 1;
    if (holds === 1) {
      before = page().overflow;
      page().overflow = "hidden";
      for (const opened of listeners) opened();
    }
    let holding = true;
    return () => {
      if (!holding) return;
      holding = false;
      holds -= 1;
      if (holds === 0) page().overflow = before;
      for (const letGo of [...waiting]) letGo();
    };
  }

  /** Whether something is open over the page. */
  const pageHeld = (): boolean => holds > 0;

  /** Calls back each time something opens over a page that had nothing over it, until it is told to stop. */
  function whenHeld(opened: () => void): () => void {
    listeners.add(opened);
    return () => void listeners.delete(opened);
  }

  /** Calls back each time something over the page is closed, until it is told to stop. More may still be open (pageHeld). */
  function whenLetGo(closed: () => void): () => void {
    waiting.add(closed);
    return () => void waiting.delete(closed);
  }

  return { holdPage, pageHeld, whenHeld, whenLetGo };
}

export const { holdPage, pageHeld, whenHeld, whenLetGo } = pageHolder(() => document.body.style);
