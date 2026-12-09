import * as Y from 'yjs';
import { nanoid } from 'nanoid';
import type { Asset, Comment, DesignMeta, DesignSnapshot, Element, Id, Page } from './types';

// A local design. The Y.Doc is the source of truth for metadata and elements;
// image bytes live in a separate IndexedDB asset store. `snapshot` is the
// immutable plain copy React reads, and edits persist as Yjs document updates.

export const LOCAL = 'local';

type Listener = () => void;
type AssetMetadata = Omit<Asset, 'bytes'>;

export interface AssetStorage {
  read: (id: Id) => Promise<Uint8Array | undefined>;
  write: (id: Id, bytes: Uint8Array, mime: string) => Promise<void>;
}

function metadataForAsset(asset: Asset): AssetMetadata {
  const { bytes: _bytes, ...metadata } = asset;
  return metadata;
}

export interface Snapshot extends DesignSnapshot {
  elementPage: Record<Id, Id>; // element id -> page id
  comments: Record<Id, Comment>;
  version: number;
}

const PENDING_META: DesignMeta = { id: '', title: 'Untitled design', width: 1080, height: 1080, unit: 'px', createdAt: 0, updatedAt: 0 };

function readMeta(m: Y.Map<unknown>): DesignMeta {
  return { ...PENDING_META, ...(m.toJSON() as Partial<DesignMeta>) };
}

export function newId(): Id {
  return nanoid(10);
}

export class DesignDoc {
  readonly ydoc: Y.Doc;
  readonly meta: Y.Map<unknown>;
  readonly pageOrder: Y.Array<Id>;
  readonly pages: Y.Map<Y.Map<unknown>>;
  readonly elements: Y.Map<Y.Map<unknown>>;
  readonly assets: Y.Map<AssetMetadata>;
  readonly comments: Y.Map<Comment>;
  readonly undo: Y.UndoManager;
  snapshot: Snapshot;
  private listeners = new Set<Listener>();
  private assetUrls = new Map<Id, string>();
  private assetBytes = new Map<Id, Uint8Array>();
  private assetStorage: AssetStorage | null = null;
  private assetWriteQueue: Promise<void> = Promise.resolve();

  constructor(ydoc = new Y.Doc()) {
    this.ydoc = ydoc;
    this.meta = ydoc.getMap('meta');
    this.pageOrder = ydoc.getArray('pageOrder');
    this.pages = ydoc.getMap('pages');
    this.elements = ydoc.getMap('elements');
    this.assets = ydoc.getMap('assets');
    this.comments = ydoc.getMap('comments');
    this.undo = new Y.UndoManager([this.meta, this.pageOrder, this.pages, this.elements], {
      trackedOrigins: new Set([LOCAL]),
      captureTimeout: 450,
    });
    this.snapshot = this.readAll();

    this.elements.observeDeep((events) => {
      const changed = new Set<Id>();
      for (const ev of events) {
        if (ev.target === this.elements) ev.changes.keys.forEach((_, k) => changed.add(k));
        else if (ev.path.length > 0) changed.add(String(ev.path[0]));
      }
      const elements = { ...this.snapshot.elements };
      changed.forEach((id) => {
        const y = this.elements.get(id);
        if (y) elements[id] = y.toJSON() as Element;
        else delete elements[id];
      });
      this.commit({ elements });
    });
    this.pages.observeDeep((events) => {
      const changed = new Set<Id>();
      for (const ev of events) {
        if (ev.target === this.pages) ev.changes.keys.forEach((_, k) => changed.add(k));
        else if (ev.path.length > 0) changed.add(String(ev.path[0]));
      }
      const pages = { ...this.snapshot.pages };
      changed.forEach((id) => {
        const y = this.pages.get(id);
        if (y) pages[id] = y.toJSON() as Page;
        else delete pages[id];
      });
      this.commit({ pages, elementPage: indexElementPages(pages) });
    });
    this.pageOrder.observe(() => this.commit({ pageOrder: this.pageOrder.toArray() }));
    this.meta.observe(() => this.commit({ meta: readMeta(this.meta) }));
    this.assets.observe(() => this.commit({}));
    this.comments.observe(() => this.commit({ comments: this.comments.toJSON() as Record<Id, Comment> }));
  }

  private readAll(): Snapshot {
    const pages: Record<Id, Page> = {};
    this.pages.forEach((y, id) => (pages[id] = y.toJSON() as Page));
    const elements: Record<Id, Element> = {};
    this.elements.forEach((y, id) => (elements[id] = y.toJSON() as Element));
    return {
      meta: readMeta(this.meta),
      pageOrder: this.pageOrder.toArray(),
      pages,
      elements,
      elementPage: indexElementPages(pages),
      comments: this.comments?.toJSON() as Record<Id, Comment> ?? {},
      version: (this.snapshot?.version ?? 0) + 1,
    };
  }

  private commit(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch, version: this.snapshot.version + 1 };
    this.listeners.forEach((l) => l());
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getSnapshot = () => this.snapshot;

  transact(fn: () => void) {
    this.ydoc.transact(fn, LOCAL);
  }

  // ---------- meta ----------
  setMeta(patch: Partial<DesignMeta>) {
    this.transact(() => {
      for (const [k, v] of Object.entries(patch)) this.meta.set(k, v);
      this.meta.set('updatedAt', Date.now());
    });
  }

  // ---------- pages ----------
  private writePage(page: Page) {
    const y = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(page)) {
      if (k === 'elementIds') {
        const arr = new Y.Array<Id>();
        arr.push(v as Id[]);
        y.set(k, arr);
      } else y.set(k, v);
    }
    this.pages.set(page.id, y);
  }

  addPage(partial: Partial<Page> = {}, index = this.pageOrder.length): Id {
    const page: Page = {
      id: newId(),
      name: '',
      background: { type: 'solid', color: '#FFFFFF' },
      elementIds: [],
      notes: '',
      transition: 'none',
      duration: 5,
      ...partial,
    };
    this.transact(() => {
      this.writePage(page);
      this.pageOrder.insert(Math.min(index, this.pageOrder.length), [page.id]);
    });
    return page.id;
  }

  updatePage(id: Id, patch: Partial<Omit<Page, 'id' | 'elementIds'>>) {
    const y = this.pages.get(id);
    if (!y) return;
    this.transact(() => {
      for (const [k, v] of Object.entries(patch)) y.set(k, v);
    });
  }

  duplicatePage(id: Id): Id | null {
    const page = this.snapshot.pages[id];
    if (!page) return null;
    const idx = this.snapshot.pageOrder.indexOf(id);
    const groupMap = new Map<Id, Id>();
    const els = cloneElements(
      page.elementIds.map((eid) => this.snapshot.elements[eid]).filter(Boolean),
      groupMap,
    );
    let newPage: Id = '';
    this.transact(() => {
      const { id: _old, elementIds: _ids, ...rest } = structuredClone(page);
      newPage = this.addPage(rest, idx + 1);
      for (const el of els) this.addElement(newPage, el);
    });
    return newPage;
  }

  deletePage(id: Id) {
    const page = this.snapshot.pages[id];
    if (!page || this.snapshot.pageOrder.length <= 1) return;
    this.transact(() => {
      page.elementIds.forEach((eid) => this.elements.delete(eid));
      this.comments.forEach((c, cid) => c.pageId === id && this.comments.delete(cid));
      const i = this.pageOrder.toArray().indexOf(id);
      if (i >= 0) this.pageOrder.delete(i, 1);
      this.pages.delete(id);
    });
  }

  movePage(id: Id, to: number) {
    const from = this.pageOrder.toArray().indexOf(id);
    if (from < 0 || from === to) return;
    this.transact(() => {
      this.pageOrder.delete(from, 1);
      this.pageOrder.insert(Math.max(0, Math.min(to, this.pageOrder.length)), [id]);
    });
  }

  // ---------- elements ----------
  addElement(pageId: Id, el: Element, index?: number) {
    const page = this.pages.get(pageId);
    if (!page) return;
    this.transact(() => {
      const y = new Y.Map<unknown>();
      for (const [k, v] of Object.entries(el)) if (v !== undefined) y.set(k, v);
      this.elements.set(el.id, y);
      const ids = page.get('elementIds') as Y.Array<Id>;
      ids.insert(index === undefined ? ids.length : Math.min(index, ids.length), [el.id]);
    });
  }

  addElements(pageId: Id, els: Element[]) {
    this.transact(() => els.forEach((el) => this.addElement(pageId, el)));
  }

  updateElement(id: Id, patch: Partial<Element>) {
    const y = this.elements.get(id);
    if (!y) return;
    this.transact(() => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) y.delete(k);
        else if (!sameValue(y.get(k), v)) y.set(k, v);
      }
    });
  }

  updateElements(patches: Record<Id, Partial<Element>>) {
    this.transact(() => {
      for (const [id, p] of Object.entries(patches)) this.updateElement(id, p);
    });
  }

  deleteElements(ids: Id[]) {
    this.transact(() => {
      for (const id of ids) {
        const pageId = this.snapshot.elementPage[id];
        const page = pageId ? this.pages.get(pageId) : undefined;
        if (page) {
          const arr = page.get('elementIds') as Y.Array<Id>;
          const i = arr.toArray().indexOf(id);
          if (i >= 0) arr.delete(i, 1);
        }
        this.elements.delete(id);
      }
    });
  }

  // Move elements to a new position in the stacking order of their page.
  reorder(ids: Id[], mode: 'front' | 'back' | 'forward' | 'backward') {
    const byPage = new Map<Id, Id[]>();
    ids.forEach((id) => {
      const p = this.snapshot.elementPage[id];
      if (p) byPage.set(p, [...(byPage.get(p) ?? []), id]);
    });
    this.transact(() => {
      byPage.forEach((moving, pageId) => {
        const yPage = this.pages.get(pageId);
        if (!yPage) return;
        const arr = yPage.get('elementIds') as Y.Array<Id>;
        const order = arr.toArray();
        const set = new Set(moving);
        let next = order.slice();
        if (mode === 'front') next = [...order.filter((i) => !set.has(i)), ...order.filter((i) => set.has(i))];
        else if (mode === 'back') next = [...order.filter((i) => set.has(i)), ...order.filter((i) => !set.has(i))];
        else if (mode === 'forward') {
          for (let i = next.length - 2; i >= 0; i--)
            if (set.has(next[i]) && !set.has(next[i + 1])) [next[i], next[i + 1]] = [next[i + 1], next[i]];
        } else {
          for (let i = 1; i < next.length; i++)
            if (set.has(next[i]) && !set.has(next[i - 1])) [next[i], next[i - 1]] = [next[i - 1], next[i]];
        }
        if (next.join() === order.join()) return;
        arr.delete(0, arr.length);
        arr.insert(0, next);
      });
    });
  }

  setPageOrderForElement(id: Id, toIndex: number) {
    const pageId = this.snapshot.elementPage[id];
    const yPage = pageId ? this.pages.get(pageId) : undefined;
    if (!yPage) return;
    const arr = yPage.get('elementIds') as Y.Array<Id>;
    const order = arr.toArray().filter((i) => i !== id);
    order.splice(Math.max(0, Math.min(toIndex, order.length)), 0, id);
    this.transact(() => {
      arr.delete(0, arr.length);
      arr.insert(0, order);
    });
  }

  moveElementsToPage(ids: Id[], pageId: Id) {
    const target = this.pages.get(pageId);
    if (!target) return;
    this.transact(() => {
      for (const id of ids) {
        const from = this.snapshot.elementPage[id];
        if (from === pageId) continue;
        const yFrom = from ? this.pages.get(from) : undefined;
        if (yFrom) {
          const arr = yFrom.get('elementIds') as Y.Array<Id>;
          const i = arr.toArray().indexOf(id);
          if (i >= 0) arr.delete(i, 1);
        }
        (target.get('elementIds') as Y.Array<Id>).push([id]);
      }
    });
  }

  // ---------- assets ----------
  setAssetStorage(storage: AssetStorage) {
    this.assetStorage = storage;
  }

  private queueAssetWrite(write: () => Promise<void>) {
    const task = this.assetWriteQueue.then(write);
    this.assetWriteQueue = task.catch(() => {});
    return task;
  }

  async waitForAssetWrites() {
    await this.assetWriteQueue;
  }

  async hydrateAssets() {
    const embedded: Asset[] = [];
    this.assets.forEach((stored, id) => {
      const bytes = (stored as AssetMetadata & { bytes?: unknown }).bytes;
      if (bytes instanceof Uint8Array) {
        this.assetBytes.set(id, bytes);
        embedded.push({ ...stored, bytes } as Asset);
      }
    });

    // Older local designs kept image bytes inside Yjs. Copy them to the asset
    // store first, then remove the binary payload from the document metadata.
    const migrated = new Map<Id, Asset>();
    if (this.assetStorage) {
      for (const asset of embedded) {
        try {
          await this.queueAssetWrite(() => this.assetStorage!.write(asset.id, asset.bytes, asset.mime));
          migrated.set(asset.id, asset);
        } catch {
          // Keep the inline bytes intact if IndexedDB cannot accept the copy.
        }
      }
    }
    if (migrated.size) {
      this.ydoc.transact(() => {
        migrated.forEach((asset, id) => this.assets.set(id, metadataForAsset(asset)));
      }, 'asset-migration');
    }

    if (!this.assetStorage) return;
    const missing = Array.from(this.assets.keys()).filter((id) => !this.assetBytes.has(id));
    const results = await Promise.all(missing.map(async (id) => [id, await this.assetStorage!.read(id)] as const));
    for (const [id, bytes] of results) if (bytes) this.assetBytes.set(id, bytes);
  }

  addAsset(asset: Asset): Promise<void> {
    // Binary image data stays out of Yjs updates; only the small descriptor is
    // synced with the design document and the bytes are stored in IndexedDB.
    this.assetBytes.set(asset.id, asset.bytes);
    const oldUrl = this.assetUrls.get(asset.id);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      this.assetUrls.delete(asset.id);
    }
    this.ydoc.transact(() => this.assets.set(asset.id, metadataForAsset(asset)), 'asset');
    const task = this.assetStorage
      ? this.queueAssetWrite(() => this.assetStorage!.write(asset.id, asset.bytes, asset.mime))
      : Promise.resolve();
    void task.catch(() => {});
    return task;
  }

  getAsset(id: Id | null | undefined): Asset | undefined {
    if (!id) return undefined;
    const stored = this.assets.get(id) as (AssetMetadata & { bytes?: unknown }) | undefined;
    if (!stored) return undefined;
    const bytes = this.assetBytes.get(id) ?? (stored.bytes instanceof Uint8Array ? stored.bytes : undefined);
    if (!bytes) return undefined;
    const { bytes: _embedded, ...metadata } = stored;
    return { ...metadata, bytes } as Asset;
  }

  listAssets(): Asset[] {
    return Array.from(this.assets.keys(), (id) => this.getAsset(id)).filter((asset): asset is Asset => !!asset);
  }

  listAssetIds(): Id[] {
    return Array.from(this.assets.keys());
  }

  assetUrl(id: Id | null | undefined): string | undefined {
    if (!id) return undefined;
    const cached = this.assetUrls.get(id);
    if (cached) return cached;
    const asset = this.getAsset(id);
    if (!asset) return undefined;
    const url = URL.createObjectURL(new Blob([asset.bytes as BlobPart], { type: asset.mime }));
    this.assetUrls.set(id, url);
    return url;
  }

  // ---------- comments (outside undo, like a chat beside the design) ----------
  setComment(c: Comment) {
    this.ydoc.transact(() => this.comments.set(c.id, c), 'comment');
  }

  deleteComment(id: Id) {
    this.ydoc.transact(() => this.comments.delete(id), 'comment');
  }

  // ---------- whole design ----------
  load(snap: DesignSnapshot, assets: Asset[] = []) {
    for (const asset of assets) {
      this.assetBytes.set(asset.id, asset.bytes);
      const oldUrl = this.assetUrls.get(asset.id);
      if (oldUrl) {
        URL.revokeObjectURL(oldUrl);
        this.assetUrls.delete(asset.id);
      }
    }
    this.ydoc.transact(() => {
      for (const [k, v] of Object.entries(snap.meta)) this.meta.set(k, v);
      this.pageOrder.delete(0, this.pageOrder.length);
      this.pages.forEach((_, k) => this.pages.delete(k));
      this.elements.forEach((_, k) => this.elements.delete(k));
      for (const id of snap.pageOrder) {
        const p = snap.pages[id];
        if (!p) continue;
        this.writePage(p);
        for (const eid of p.elementIds) {
          const el = snap.elements[eid];
          if (!el) continue;
          const y = new Y.Map<unknown>();
          for (const [k, v] of Object.entries(el)) if (v !== undefined) y.set(k, v);
          this.elements.set(eid, y);
        }
      }
      this.pageOrder.push(snap.pageOrder.filter((id) => snap.pages[id]));
      for (const asset of assets) this.assets.set(asset.id, metadataForAsset(asset));
    }, 'load');
    for (const asset of assets) {
      if (this.assetStorage) this.queueAssetWrite(() => this.assetStorage!.write(asset.id, asset.bytes, asset.mime)).catch(() => {});
    }
    this.undo.clear();
  }

  toSnapshot(): DesignSnapshot {
    const { meta, pageOrder, pages, elements } = this.snapshot;
    return structuredClone({ meta, pageOrder, pages, elements });
  }

  destroy() {
    this.assetUrls.forEach((u) => URL.revokeObjectURL(u));
    this.assetUrls.clear();
    this.assetBytes.clear();
    this.undo.destroy();
    this.ydoc.destroy();
  }
}

function indexElementPages(pages: Record<Id, Page>) {
  const out: Record<Id, Id> = {};
  for (const p of Object.values(pages)) for (const e of p.elementIds) out[e] = p.id;
  return out;
}

function sameValue(a: unknown, b: unknown) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

// Copy an element with a fresh id. Elements that shared a group keep sharing
// a (new) group, so duplicating a grouped selection stays grouped.
// Copy a set of elements together: connector lines follow the copies of the
// shapes they were stuck to, and let go of anything left behind.
export function cloneElements(els: Element[], groupMap = new Map<Id, Id>()): Element[] {
  const ids = new Map<Id, Id>();
  const copies = els.map((el) => {
    const c = cloneElement(el, groupMap);
    ids.set(el.id, c.id);
    return c;
  });
  for (const c of copies) {
    if (c.type !== 'line') continue;
    if (c.from) c.from = ids.get(c.from);
    if (c.to) c.to = ids.get(c.to);
  }
  return copies;
}

export function cloneElement(el: Element, groupMap = new Map<Id, Id>()): Element {
  const copy = structuredClone(el);
  copy.id = newId();
  if (copy.groupId) {
    if (!groupMap.has(copy.groupId)) groupMap.set(copy.groupId, newId());
    copy.groupId = groupMap.get(copy.groupId);
  }
  return copy;
}
