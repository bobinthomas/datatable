import type { ImportedTable } from '../import/tableFromCsv';

const DB_NAME = 'variant-pricing-table';
const DB_VERSION = 1;
const STORE = 'tables';
const LAST_TABLE_KEY = 'variant-pricing-table.last-table.v1';

/** An imported table as persisted locally, with its schema and rows. */
export interface SavedTable extends ImportedTable {
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser has no local storage database.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Could not open the local database.'));
  });
  return dbPromise;
}

function run<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = operation(transaction.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(request.error ?? new Error('Local storage request failed.'));
      }),
  );
}

/** Newest first, so the most recently imported table is easiest to reopen. */
export async function listSavedTables(): Promise<SavedTable[]> {
  const records = await run<SavedTable[]>(
    'readonly',
    (store) => store.getAll() as IDBRequest<SavedTable[]>,
  );
  return records.sort((left, right) => right.updatedAt - left.updatedAt);
}

/** Inserts or replaces a table; the schema, rows and name are all stored. */
export async function saveTable(table: ImportedTable): Promise<SavedTable> {
  const record: SavedTable = { ...table, updatedAt: Date.now() };
  await run('readwrite', (store) => store.put(record));
  return record;
}

export async function deleteSavedTable(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
}

/** The table to reopen on the next visit; cleared when the demo is shown. */
export function getLastTableId(): string | null {
  try {
    return window.localStorage.getItem(LAST_TABLE_KEY);
  } catch {
    return null;
  }
}

export function setLastTableId(id: string | null): void {
  try {
    if (id == null) window.localStorage.removeItem(LAST_TABLE_KEY);
    else window.localStorage.setItem(LAST_TABLE_KEY, id);
  } catch {
    // Private mode or storage disabled: the last table simply is not remembered.
  }
}
