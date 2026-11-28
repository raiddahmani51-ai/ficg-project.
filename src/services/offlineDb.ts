import {GameCode, GameInfo, NewsArticle, SyncManifest} from '../types/ficg';

const DB_NAME = 'ficg_offline_db';
const DB_VERSION = 1;

const STORES = {
  manifest: 'manifest',
  games: 'games',
  news: 'news',
  codes: 'codes',
  savedOffline: 'saved_offline',
} as const;

export interface SavedOfflineEntry {
  key: string; // 'news:<id>' | 'code:<id>'
  type: 'news' | 'code';
  itemId: string;
  savedAt: string;
}

export interface OfflineBundleSnapshot {
  manifest: SyncManifest | null;
  games: GameInfo[];
  news: NewsArticle[];
  codes: GameCode[];
  savedKeys: string[];
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.manifest)) {
        db.createObjectStore(STORES.manifest, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORES.games)) {
        db.createObjectStore(STORES.games, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORES.news)) {
        db.createObjectStore(STORES.news, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORES.codes)) {
        db.createObjectStore(STORES.codes, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORES.savedOffline)) {
        db.createObjectStore(STORES.savedOffline, {keyPath: 'key'});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function readOfflineSnapshot(): Promise<OfflineBundleSnapshot> {
  try {
    const db = await openOfflineDb();
    const [manifests, games, news, codes, savedEntries] = await Promise.all([
      readAllFromStore<SyncManifest & {id: string}>(db, STORES.manifest),
      readAllFromStore<GameInfo>(db, STORES.games),
      readAllFromStore<NewsArticle>(db, STORES.news),
      readAllFromStore<GameCode>(db, STORES.codes),
      readAllFromStore<SavedOfflineEntry>(db, STORES.savedOffline),
    ]);
    db.close();
    const manifestRow = manifests.find((m) => m.id === 'current') || null;
    return {
      manifest: manifestRow,
      games,
      news: news.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
      codes: codes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      savedKeys: savedEntries.map((s) => s.key),
    };
  } catch {
    return {manifest: null, games: [], news: [], codes: [], savedKeys: []};
  }
}

export async function writeOfflineBundle(payload: {
  manifest: SyncManifest;
  games: GameInfo[];
  news: NewsArticle[];
  codes: GameCode[];
}): Promise<SyncManifest> {
  const db = await openOfflineDb();
  const syncedManifest: SyncManifest & {id: string} = {
    id: 'current',
    releaseVersion: payload.manifest.releaseVersion,
    releaseLabel: payload.manifest.releaseLabel,
    lastWeeklyPublishedAt: payload.manifest.lastWeeklyPublishedAt,
    lastClientSyncedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORES.manifest, STORES.games, STORES.news, STORES.codes],
      'readwrite'
    );
    const manifestStore = tx.objectStore(STORES.manifest);
    const gamesStore = tx.objectStore(STORES.games);
    const newsStore = tx.objectStore(STORES.news);
    const codesStore = tx.objectStore(STORES.codes);

    manifestStore.put(syncedManifest);

    gamesStore.clear();
    for (const g of payload.games) gamesStore.put(g);

    newsStore.clear();
    for (const n of payload.news) newsStore.put(n);

    codesStore.clear();
    for (const c of payload.codes) codesStore.put(c);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
  return syncedManifest;
}

export async function toggleSavedOfflineItem(
  type: 'news' | 'code',
  itemId: string
): Promise<string[]> {
  const db = await openOfflineDb();
  const key = `${type}:${itemId}`;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.savedOffline, 'readwrite');
    const store = tx.objectStore(STORES.savedOffline);
    const getReq = store.get(key);
    getReq.onsuccess = () => {
      if (getReq.result) {
        store.delete(key);
      } else {
        const entry: SavedOfflineEntry = {
          key,
          type,
          itemId,
          savedAt: new Date().toISOString(),
        };
        store.put(entry);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  const all = await readAllFromStore<SavedOfflineEntry>(db, STORES.savedOffline);
  db.close();
  return all.map((e) => e.key);
}
