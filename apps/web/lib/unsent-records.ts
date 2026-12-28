import { UNSENT_DATABASE, answerOf, destroyUnsent, inTurn, unsentStorage } from "./unsent-database";

// Reading and writing the photographs still to be sent (lib/unsent-database.ts).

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

export const clearUnsent = ({ records, locks }: UnsentBrowser): Promise<void> => inTurn(locks, records.destroy);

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
    destroy: () => destroyUnsent(databases),
  };
}

/** This browser's own storage, or null where it has none (or on the server, which never has). */
export function unsentBrowser(): UnsentBrowser | null {
  const storage = unsentStorage();
  return storage && { records: databaseRecords(storage.databases), locks: storage.locks };
}
