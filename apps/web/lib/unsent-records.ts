/**
 * Where the website writes down the photographs still to be sent: one IndexedDB database, and clearing it. It stands apart from
 * lib/upload-store-web.ts because the home page clears it too and must stay light.
 */

export const UNSENT_DATABASE = "ajinkyans-unsent";
/** Held by whoever changes the records, so a photograph on its way cannot land in a store being cleared. */
export const UNSENT_LOCK = "ajinkyans-unsent";

/** Who the store is open for, what is known of each photograph, and the two large copies of each, read one at a time. */
const SHELVES = ["owner", "photographs", "copies"] as const;
export type Shelf = (typeof SHELVES)[number];
/** No value takes the record away. */
export type Change = { shelf: Shelf; key: string; value?: unknown };

/** What the store needs of a device's storage. Any of it may fail at any moment. */
export type DeviceRecords = {
  read: <T>(shelf: Shelf, key: string) => Promise<T | undefined>;
  readAll: <T>(shelf: Shelf) => Promise<T[]>;
  /** All of them or none. */
  write: (changes: readonly Change[]) => Promise<void>;
  destroy: () => Promise<void>;
};

export type UnsentBrowser = { records: DeviceRecords; locks: LockManager };

/** One change at a time, for every page that is open. */
export const inTurn = <T>(locks: LockManager, work: () => Promise<T>): Promise<T> => locks.request(UNSENT_LOCK, work) as Promise<T>;

export const clearUnsent = ({ records, locks }: UnsentBrowser): Promise<void> => inTurn(locks, records.destroy);

const answerOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open(databases: IDBFactory): Promise<IDBDatabase> {
  const request = databases.open(UNSENT_DATABASE, 1);
  request.onupgradeneeded = () => {
    for (const shelf of SHELVES) request.result.createObjectStore(shelf);
  };
  return answerOf(request);
}

export function databaseRecords(databases: IDBFactory): DeviceRecords {
  // Opened for each piece of work and closed after it, so no page left open stands in the way of deleting the database.
  async function using<T>(mode: IDBTransactionMode, shelves: Shelf[], work: (transaction: IDBTransaction) => Promise<T> | void): Promise<T | void> {
    const database = await open(databases);
    try {
      const transaction = database.transaction(shelves, mode);
      const finished = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
      const [found] = await Promise.all([work(transaction), finished]);
      return found;
    } finally {
      database.close();
    }
  }
  return {
    read: <T>(shelf: Shelf, key: string) => using("readonly", [shelf], (at) => answerOf(at.objectStore(shelf).get(key) as IDBRequest<T | undefined>)) as Promise<T | undefined>,
    readAll: <T>(shelf: Shelf) => using("readonly", [shelf], (at) => answerOf(at.objectStore(shelf).getAll() as IDBRequest<T[]>)) as Promise<T[]>,
    write: (changes) =>
      using("readwrite", [...SHELVES], (at) => {
        for (const { shelf, key, value } of changes) {
          if (value === undefined) at.objectStore(shelf).delete(key);
          else at.objectStore(shelf).put(value, key);
        }
      }),
    destroy: async () => void (await answerOf(databases.deleteDatabase(UNSENT_DATABASE))),
  };
}

/** This browser's own storage, or null where it has none (or on the server, which never has). */
export function unsentBrowser(): UnsentBrowser | null {
  if (typeof window === "undefined" || !("indexedDB" in window) || !navigator.locks) return null;
  return { records: databaseRecords(window.indexedDB), locks: navigator.locks };
}
