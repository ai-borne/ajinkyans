/**
 * The website's one IndexedDB database of photographs still to be sent, and clearing it. It stands apart from lib/unsent-records.ts, which
 * reads and writes it, because the home page only ever clears it and must stay light.
 */

export const UNSENT_DATABASE = "ajinkyans-unsent";
/** Held by whoever changes the records, so a photograph on its way cannot land in a store being cleared. */
export const UNSENT_LOCK = "ajinkyans-unsent";

/** One change at a time, for every page that is open. */
export const inTurn = <T>(locks: LockManager, work: () => Promise<T>): Promise<T> => locks.request(UNSENT_LOCK, work) as Promise<T>;

export const answerOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const destroyUnsent = async (databases: IDBFactory): Promise<void> => void (await answerOf(databases.deleteDatabase(UNSENT_DATABASE)));

/** This browser's own storage, or null where it has none (or on the server, which never has). */
export function unsentStorage(): { databases: IDBFactory; locks: LockManager } | null {
  if (typeof window === "undefined" || !("indexedDB" in window) || !navigator.locks) return null;
  return { databases: window.indexedDB, locks: navigator.locks };
}
