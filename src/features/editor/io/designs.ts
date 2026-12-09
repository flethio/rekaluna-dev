import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import { DesignDoc, newId, type AssetStorage } from "../doc/design";
import type { Asset, DesignMeta, DesignSnapshot, Page } from "../doc/types";
import { PRINT_FORMATS, formatPixels, type PrintFormat } from "../doc/formats";

const INDEX_DB = "rekaluna-editor-index-v1";
const ASSET_DB = "rekaluna-editor-assets-v1";
const DESIGN_DB_PREFIX = "rekaluna-editor-design-";
const INDEX_STORE = "designs";
const ASSET_STORE = "assets";

export interface DesignEntry {
  id: string;
  title: string;
  width: number;
  height: number;
  formatId?: string;
  pageCount: number;
  updatedAt: number;
}

export interface OpenDesign {
  doc: DesignDoc;
  persistence: IndexeddbPersistence;
  close: () => Promise<void>;
}

let indexDb: Promise<IDBDatabase> | null = null;
function openIndexDb() {
  if (!indexDb) {
    indexDb = new Promise((resolve, reject) => {
      const request = indexedDB.open(INDEX_DB, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(INDEX_STORE)) db.createObjectStore(INDEX_STORE);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          indexDb = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not open local design storage"));
    });
  }
  return indexDb;
}

let assetDb: Promise<IDBDatabase> | null = null;
function openAssetDb() {
  if (!assetDb) {
    assetDb = new Promise((resolve, reject) => {
      const request = indexedDB.open(ASSET_DB, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(ASSET_STORE)) {
          const assets = db.createObjectStore(ASSET_STORE, { keyPath: "key" });
          assets.createIndex("by-design", "designId");
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          assetDb = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not open local image storage"));
    });
  }
  return assetDb;
}

async function readEntry(id: string): Promise<DesignEntry | undefined> {
  const db = await openIndexDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(INDEX_STORE, "readonly").objectStore(INDEX_STORE).get(id);
    request.onsuccess = () => resolve(request.result as DesignEntry | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function writeEntry(entry: DesignEntry) {
  const db = await openIndexDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(INDEX_STORE, "readwrite");
    tx.objectStore(INDEX_STORE).put(entry, entry.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Local design index write was aborted"));
  });
}

interface StoredAssetBytes {
  key: string;
  designId: string;
  assetId: string;
  bytes: Uint8Array;
}

const assetRecordKey = (designId: string, assetId: string) => JSON.stringify([designId, assetId]);

function readAssetBytes(designId: string, assetId: string) {
  return openAssetDb().then((db) => new Promise<Uint8Array | undefined>((resolve, reject) => {
    const request = db.transaction(ASSET_STORE, "readonly").objectStore(ASSET_STORE).get(assetRecordKey(designId, assetId));
    request.onsuccess = () => {
      const value = request.result as StoredAssetBytes | undefined;
      const bytes: unknown = value?.bytes;
      if (bytes instanceof Uint8Array) resolve(bytes);
      else if (bytes instanceof ArrayBuffer) resolve(new Uint8Array(bytes));
      else resolve(undefined);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not read a local image"));
  }));
}

function writeAssetBytes(designId: string, assetId: string, bytes: Uint8Array) {
  return openAssetDb().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ASSET_STORE, "readwrite");
    const record: StoredAssetBytes = {
      key: assetRecordKey(designId, assetId),
      designId,
      assetId,
      bytes,
    };
    tx.objectStore(ASSET_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save an image in local storage"));
    tx.onabort = () => reject(tx.error ?? new Error("Local image storage was aborted"));
  }));
}

function removeAssetBytes(designId: string, assetIds: string[]) {
  if (!assetIds.length) return Promise.resolve();
  return openAssetDb().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ASSET_STORE, "readwrite");
    const store = tx.objectStore(ASSET_STORE);
    for (const assetId of assetIds) store.delete(assetRecordKey(designId, assetId));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not remove local images"));
    tx.onabort = () => reject(tx.error ?? new Error("Local image removal was aborted"));
  }));
}

function removeAllAssetBytes(designId: string) {
  return openAssetDb().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ASSET_STORE, "readwrite");
    const request = tx.objectStore(ASSET_STORE).index("by-design").openCursor(IDBKeyRange.only(designId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    request.onerror = () => reject(request.error ?? new Error("Could not remove local images"));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not remove local images"));
    tx.onabort = () => reject(tx.error ?? new Error("Local image removal was aborted"));
  }));
}

function assetStorageFor(designId: string): AssetStorage {
  return {
    read: (assetId) => readAssetBytes(designId, assetId),
    write: (assetId, bytes) => writeAssetBytes(designId, assetId, bytes),
    remove: (assetIds) => removeAssetBytes(designId, assetIds),
  };
}

export async function listDesigns(): Promise<DesignEntry[]> {
  const db = await openIndexDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(INDEX_STORE, "readonly").objectStore(INDEX_STORE).openCursor();
    const entries: DesignEntry[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        entries.push(cursor.value as DesignEntry);
        cursor.continue();
      } else resolve(entries.sort((a, b) => b.updatedAt - a.updatedAt));
    };
    request.onerror = () => reject(request.error);
  });
}

function entryFor(doc: DesignDoc, updatedAt = Date.now()): DesignEntry {
  const { meta, pageOrder } = doc.snapshot;
  return { id: meta.id, title: meta.title, width: meta.width, height: meta.height, formatId: meta.formatId, pageCount: pageOrder.length, updatedAt };
}

export async function createDesign(options: {
  format?: PrintFormat;
  orientation?: "portrait" | "landscape";
  widthMm?: number;
  heightMm?: number;
  title?: string;
  snapshot?: DesignSnapshot;
  assets?: Asset[];
} = {}): Promise<string> {
  const format = options.format ?? PRINT_FORMATS.find((item) => item.id === "a4")!;
  const orientation = options.orientation ?? "portrait";
  const id = newId();
  const now = Date.now();
  const pageId = newId();
  const hasCustomSize = Number.isFinite(options.widthMm) && Number.isFinite(options.heightMm);
  const { width, height } = options.snapshot
    ? { width: options.snapshot.meta.width, height: options.snapshot.meta.height }
    : hasCustomSize
      ? { width: (options.widthMm! * 96) / 25.4, height: (options.heightMm! * 96) / 25.4 }
      : formatPixels(format, orientation);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("The design has invalid page dimensions.");
  }
  const page: Page = {
    id: pageId,
    name: "Page 1",
    background: { type: "solid", color: "#FFFFFF" },
    elementIds: [],
    notes: "",
    transition: "none",
    duration: 5,
    print: { safeMarginMm: 5, bleedMm: 0, cropMarks: false },
  };
  const meta: DesignMeta = options.snapshot
    ? {
        ...options.snapshot.meta,
        id,
        title: options.title ?? options.snapshot.meta.title,
        createdAt: now,
        updatedAt: now,
      }
    : {
        id,
        title: options.title ?? `${format.label} print design`,
        width,
        height,
        unit: "px",
        createdAt: now,
        updatedAt: now,
        formatId: hasCustomSize ? undefined : format.id,
      };
  const ydoc = new Y.Doc();
  const persistence = new IndexeddbPersistence(`${DESIGN_DB_PREFIX}${id}`, ydoc);
  await persistence.whenSynced;
  const doc = new DesignDoc(ydoc);
  doc.setAssetStorage(assetStorageFor(id));
  if (options.snapshot) {
    const copiedMeta = { ...options.snapshot.meta, ...meta, title: options.title ?? `${options.snapshot.meta.title} copy` };
    await doc.load({ ...options.snapshot, meta: copiedMeta }, options.assets ?? []);
  } else {
    await doc.load({ meta, pageOrder: [pageId], pages: { [pageId]: page }, elements: {} });
  }
  await doc.waitForAssetWrites();
  await writeEntry(entryFor(doc));
  await persistence.whenSynced;
  await persistence.destroy();
  doc.destroy();
  return id;
}

export async function openDesign(id: string): Promise<OpenDesign | null> {
  const entry = await readEntry(id);
  if (!entry) return null;
  const ydoc = new Y.Doc();
  const persistence = new IndexeddbPersistence(`${DESIGN_DB_PREFIX}${id}`, ydoc);
  await persistence.whenSynced;
  const doc = new DesignDoc(ydoc);
  doc.setAssetStorage(assetStorageFor(id));
  if (!doc.snapshot.pageOrder.length) {
    await persistence.destroy();
    doc.destroy();
    return null;
  }
  await doc.hydrateAssets();
  let timer = 0;
  let closed = false;
  const onUpdate = (_update: Uint8Array, origin: unknown) => {
    if (origin === "load" || closed) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void writeEntry(entryFor(doc)).catch(() => {});
    }, 800);
  };
  ydoc.on("update", onUpdate);
  return {
    doc,
    persistence,
    close: async () => {
      closed = true;
      window.clearTimeout(timer);
      ydoc.off("update", onUpdate);
      await doc.waitForAssetWrites();
      await writeEntry(entryFor(doc)).catch(() => {});
      await persistence.destroy();
      doc.destroy();
    },
  };
}

export async function renameDesign(id: string, title: string) {
  const open = await openDesign(id);
  if (!open) return false;
  open.doc.setMeta({ title: title.trim().slice(0, 120) || "Untitled print design" });
  await open.close();
  return true;
}

export async function deleteDesign(id: string) {
  await removeAllAssetBytes(id);
  const db = await openIndexDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(INDEX_STORE, "readwrite");
    tx.objectStore(INDEX_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  indexedDB.deleteDatabase(`${DESIGN_DB_PREFIX}${id}`);
}

export async function duplicateDesign(id: string): Promise<string | null> {
  const opened = await openDesign(id);
  if (!opened) return null;
  const snapshot = opened.doc.toSnapshot();
  const assets = opened.doc.listAssets();
  await opened.close();
  return createDesign({
    snapshot,
    assets,
    format: PRINT_FORMATS.find((format) => format.id === snapshot.meta.formatId) ?? PRINT_FORMATS[1],
    title: `${snapshot.meta.title} copy`,
  });
}
