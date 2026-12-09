import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import 'fake-indexeddb/auto';
import * as Y from 'yjs';
import { createServer } from 'vite';

globalThis.window = globalThis;

let server;
let storage;
let database;
let factory;
let fileFormat;

before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
  });
  storage = await server.ssrLoadModule('/src/features/editor/opentempl/io/designs.ts');
  database = await server.ssrLoadModule('/src/features/editor/opentempl/io/db.ts');
  factory = await server.ssrLoadModule('/src/features/editor/opentempl/doc/factory.ts');
  fileFormat = await server.ssrLoadModule('/src/features/editor/opentempl/export/tavlaFile.ts');
});

after(async () => {
  await server?.close();
});

test('image bytes stay outside Yjs and persist in local IndexedDB', async () => {
  const id = await storage.createDesign({ meta: { title: 'Image persistence test' } });
  let opened;
  try {
    opened = await storage.openDesign(id);
    assert.ok(opened);
    const pageId = opened.doc.snapshot.pageOrder[0];
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    await opened.doc.addAsset({ id: 'asset-persistence-test', mime: 'image/png', width: 2, height: 2, name: 'sample.png', bytes });
    const image = factory.makeImage({ assetId: 'asset-persistence-test', x: 12, y: 18, w: 80, h: 60 });
    opened.doc.addElement(pageId, image);

    assert.equal(Object.hasOwn(opened.doc.assets.get('asset-persistence-test'), 'bytes'), false);
    assert.deepEqual(Array.from(opened.doc.getAsset('asset-persistence-test').bytes), Array.from(bytes));
    await opened.close();
    opened = null;

    opened = await storage.openDesign(id);
    assert.ok(opened);
    assert.equal(opened.doc.snapshot.elements[image.id].assetId, 'asset-persistence-test');
    assert.deepEqual(Array.from(opened.doc.getAsset('asset-persistence-test').bytes), Array.from(bytes));
    assert.deepEqual(opened.doc.listAssetIds(), ['asset-persistence-test']);
  } finally {
    await opened?.close();
    await storage.deleteDesign(id);
  }
});

test('existing inline-Yjs image assets migrate to the separate local asset store', async () => {
  const id = await storage.createDesign({ meta: { title: 'Legacy inline image test' } });
  let opened;
  const legacy = new Y.Doc();
  try {
    opened = await storage.openDesign(id);
    assert.ok(opened);
    legacy.getMap('assets').set('legacy-image', {
      id: 'legacy-image',
      mime: 'image/png',
      width: 1,
      height: 1,
      name: 'legacy.png',
      bytes: new Uint8Array([5, 4, 3, 2, 1]),
    });
    Y.applyUpdate(opened.doc.ydoc, Y.encodeStateAsUpdate(legacy));

    await opened.doc.hydrateAssets();
    await opened.doc.waitForAssetWrites();
    assert.equal(Object.hasOwn(opened.doc.assets.get('legacy-image'), 'bytes'), false);
    assert.deepEqual(Array.from(opened.doc.getAsset('legacy-image').bytes), [5, 4, 3, 2, 1]);
    await opened.close();
    opened = null;

    opened = await storage.openDesign(id);
    assert.deepEqual(Array.from(opened.doc.getAsset('legacy-image').bytes), [5, 4, 3, 2, 1]);
  } finally {
    legacy.destroy();
    await opened?.close();
    await storage.deleteDesign(id);
  }
});

test('design deletion removes local assets even when the index is stale', async () => {
  const id = await storage.createDesign({ meta: { title: 'Asset cleanup test' } });
  const assetId = 'asset-cleanup-test';
  const assetKey = `opentempl-design-asset:${id}:${encodeURIComponent(assetId)}`;
  const unrelatedKey = `unrelated-media-${id}`;
  let opened;
  try {
    opened = await storage.openDesign(id);
    await opened.doc.addAsset({ id: assetId, mime: 'image/png', width: 1, height: 1, name: 'cleanup.png', bytes: new Uint8Array([1, 2, 3]) });
    await opened.close();
    opened = null;

    const entry = await database.db.get('designs', id);
    await database.db.set('designs', id, { ...entry, assetIds: [] });
    await database.db.set('media', unrelatedKey, new Blob(['keep this media']));
    await storage.deleteDesign(id);

    assert.equal(await database.db.get('media', assetKey), undefined);
    assert.ok(await database.db.get('media', unrelatedKey));
  } finally {
    await opened?.close();
    await storage.deleteDesign(id);
    await database.db.del('media', unrelatedKey);
  }
});

test('bulk design deletion removes each local asset set and notifies once', async () => {
  const ids = await Promise.all([
    storage.createDesign({ meta: { title: 'Bulk delete one' } }),
    storage.createDesign({ meta: { title: 'Bulk delete two' } }),
  ]);
  const assetKeys = ids.map((id) => `opentempl-design-asset:${id}:bulk-test`);
  for (const key of assetKeys) await database.db.set('media', key, new Blob(['asset']));
  let notifications = 0;
  const unsubscribe = storage.onDesignsChange(() => notifications++);
  try {
    await storage.deleteDesigns(ids);
    const remaining = await storage.listDesigns();
    assert.equal(ids.some((id) => remaining.some((entry) => entry.id === id)), false);
    for (const key of assetKeys) assert.equal(await database.db.get('media', key), undefined);
    assert.equal(notifications, 1);
  } finally {
    unsubscribe();
    await storage.deleteDesigns(ids);
  }
});

test('legacy TAVLA1 and TAVLA2 files remain readable', () => {
  const encoder = new TextEncoder();
  const update = new Uint8Array([9, 8, 7]);
  const oldV1 = new Uint8Array([...fileFormat.TAVLA_MAGIC, ...update]);
  assert.deepEqual(Array.from(fileFormat.readTavlaFile(oldV1).update), Array.from(update));

  const header = encoder.encode(JSON.stringify({ update: update.length, media: [{ id: 'clip', mime: 'video/webm', size: 2 }] }));
  const headerLength = new Uint8Array(4);
  new DataView(headerLength.buffer).setUint32(0, header.length, true);
  const oldV2 = new Uint8Array([
    84, 65, 86, 76, 65, 50, 10,
    ...headerLength,
    ...header,
    ...update,
    10,
    11,
  ]);
  const decoded = fileFormat.readTavlaFile(oldV2);
  assert.ok(decoded);
  assert.deepEqual(Array.from(decoded.update), Array.from(update));
  assert.deepEqual(decoded.assets, []);
  assert.equal(decoded.media[0].blob.size, 2);
  assert.equal(decoded.media[0].blob.type, 'video/webm');
});

test('self-contained .opentempl export imports its local image bytes', async () => {
  const id = await storage.createDesign({ meta: { title: 'Portable image test' } });
  let opened;
  let imported;
  let importedId;
  try {
    opened = await storage.openDesign(id);
    assert.ok(opened);
    const pageId = opened.doc.snapshot.pageOrder[0];
    const bytes = new Uint8Array([0, 1, 2, 3, 250, 251, 252]);
    await opened.doc.addAsset({ id: 'asset-portable-test', mime: 'image/webp', width: 3, height: 2, name: 'portable.webp', bytes, credit: 'Test asset' });
    opened.doc.addElement(pageId, factory.makeImage({ assetId: 'asset-portable-test', x: 5, y: 9, w: 70, h: 45 }));

    const blob = await fileFormat.writeTavlaFile(opened.doc);
    const encoded = new Uint8Array(await blob.arrayBuffer());
    const decoded = fileFormat.readTavlaFile(encoded);
    assert.ok(decoded);
    assert.equal(new TextDecoder().decode(encoded.slice(0, 7)), 'TAVLA3\n');
    assert.equal(decoded.assets.length, 1);
    assert.deepEqual(Array.from(decoded.assets[0].bytes), Array.from(bytes));
    assert.equal(decoded.assets[0].credit, 'Test asset');

    const file = new File([blob], 'portable.opentempl', { type: 'application/x-opentempl' });
    importedId = await storage.importDesign(file);
    assert.ok(importedId);
    imported = await storage.openDesign(importedId);
    assert.ok(imported);
    assert.deepEqual(Array.from(imported.doc.getAsset('asset-portable-test').bytes), Array.from(bytes));
    assert.equal(Object.values(imported.doc.snapshot.elements)[0].assetId, 'asset-portable-test');
  } finally {
    await opened?.close();
    await imported?.close();
    if (importedId) await storage.deleteDesign(importedId);
    await storage.deleteDesign(id);
  }
});
