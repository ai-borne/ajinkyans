import { SIGNED_OUT_KEY } from "./tell-signed-out";

/**
 * Calls back once another open tab of the app says that the member is signed out (lib/tell-signed-out.ts). Gives back the way to stop
 * listening. An app has one window, so there it never does.
 */
export function onSignedOut(heard: () => void, page: Pick<Window, "addEventListener" | "removeEventListener"> = window): () => void {
  const onNote = ({ key }: StorageEvent) => void (key === SIGNED_OUT_KEY && heard());
  page.addEventListener("storage", onNote);
  return () => page.removeEventListener("storage", onNote);
}
