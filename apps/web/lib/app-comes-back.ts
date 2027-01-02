/** Calls back each time the app is in front of the member again after it was put away, until it is told to stop. The web version is here; an app has its own such event. */
export function whenAppComesBack(run: () => void): () => void {
  const look = () => {
    if (document.visibilityState === "visible") run();
  };
  document.addEventListener("visibilitychange", look);
  return () => document.removeEventListener("visibilitychange", look);
}
