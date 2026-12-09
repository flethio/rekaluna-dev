import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import "fake-indexeddb/auto";
import { createServer } from "vite";

globalThis.window = globalThis;

let server;
let DesignDoc;
let newId;
let makeShape;
let makeImage;
let PRINT_FORMATS;
let formatPixels;
let orientationFor;
let mmToPx;
let collectTargets;
let snapBox;
let renderPageSvg;
let safeRasterScale;
let createDesign;
let openDesign;
let deleteDesign;
let duplicateDesign;
let EditorSession;
let downloadDesignJson;
let loadDesignFile;

before(async () => {
  server = await createServer({
    configFile: false,
    plugins: [],
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
  });
  ({ DesignDoc, newId } = await server.ssrLoadModule("/src/features/editor/doc/design.ts"));
  ({ makeShape, makeImage } = await server.ssrLoadModule("/src/features/editor/doc/factory.ts"));
  ({ PRINT_FORMATS, formatPixels, orientationFor } = await server.ssrLoadModule("/src/features/editor/doc/formats.ts"));
  ({ mmToPx } = await server.ssrLoadModule("/src/features/editor/print/units.ts"));
  ({ collectTargets, snapBox } = await server.ssrLoadModule("/src/features/editor/canvas/snap.ts"));
  ({ renderPageSvg, safeRasterScale } = await server.ssrLoadModule("/src/features/editor/export/render.tsx"));
  ({ createDesign, openDesign, deleteDesign, duplicateDesign } = await server.ssrLoadModule("/src/features/editor/io/designs.ts"));
  ({ EditorSession } = await server.ssrLoadModule("/src/features/editor/engine/session.ts"));
  ({ downloadDesignJson, loadDesignFile } = await server.ssrLoadModule("/src/features/editor/io/import.ts"));
});

after(async () => {
  await server?.close();
});

function blankDesign() {
  const id = newId();
  const pageId = newId();
  const doc = new DesignDoc();
  doc.load({
    meta: { id, title: "Test design", width: 400, height: 600, unit: "px", createdAt: 1, updatedAt: 1 },
    pageOrder: [pageId],
    pages: {
      [pageId]: {
        id: pageId,
        name: "Page 1",
        background: { type: "solid", color: "#ffffff" },
        elementIds: [],
        notes: "",
        transition: "none",
        duration: 5,
        print: { safeMarginMm: 5, bleedMm: 3, cropMarks: true },
      },
    },
    elements: {},
  });
  return { doc, pageId };
}

test("print presets keep physical dimensions and orientation in CSS pixels", () => {
  const a4 = PRINT_FORMATS.find((format) => format.id === "a4");
  assert.ok(a4);
  const portrait = formatPixels(a4, "portrait");
  const landscape = formatPixels(a4, "landscape");
  assert.ok(Math.abs(portrait.width - mmToPx(210)) < 1e-8);
  assert.ok(Math.abs(portrait.height - mmToPx(297)) < 1e-8);
  assert.equal(landscape.width, portrait.height);
  assert.equal(landscape.height, portrait.width);
  assert.equal(orientationFor(landscape.width, landscape.height), "landscape");
});

test("document page and element changes participate in undo and redo", () => {
  const { doc, pageId } = blankDesign();
  const shape = makeShape("rect", { x: 20, y: 25, w: 80, h: 60, fill: { type: "solid", color: "#9c1c26" } });
  doc.addElement(pageId, shape);
  assert.deepEqual(doc.snapshot.pages[pageId].elementIds, [shape.id]);
  doc.undo.stopCapturing();
  doc.updateElement(shape.id, { x: 45 });
  assert.equal(doc.snapshot.elements[shape.id].x, 45);
  doc.undo.undo();
  assert.equal(doc.snapshot.elements[shape.id].x, 20);
  doc.undo.undo();
  assert.equal(doc.snapshot.elements[shape.id], undefined);
  doc.undo.redo();
  assert.equal(doc.snapshot.elements[shape.id].x, 20);
  doc.destroy();
});

test("page duplication creates a separate page and element IDs", () => {
  const { doc, pageId } = blankDesign();
  const shape = makeShape("ellipse", { x: 30, y: 40, w: 70, h: 70 });
  doc.addElement(pageId, shape);
  const copyId = doc.duplicatePage(pageId);
  assert.ok(copyId);
  assert.equal(doc.snapshot.pageOrder.length, 2);
  const copy = doc.snapshot.pages[copyId];
  assert.equal(copy.elementIds.length, 1);
  assert.notEqual(copy.elementIds[0], shape.id);
  assert.deepEqual(doc.snapshot.elements[copy.elementIds[0]], { ...doc.snapshot.elements[shape.id], id: copy.elementIds[0] });
  doc.destroy();
});

test("smart snapping aligns a moving object's center to the page center", () => {
  const targets = collectTargets("page", { w: 100, h: 100 }, []);
  const result = snapBox({ x: 44, y: 45, w: 10, h: 10 }, targets, 2);
  assert.equal(result.dx, 1);
  assert.equal(result.dy, 0);
  assert.ok(result.guides.some((guide) => guide.axis === "x" && guide.pos === 50));
});

test("shared SVG output includes print bleed and crop marks; raster limits are enforced", () => {
  const { doc, pageId } = blankDesign();
  doc.addElement(pageId, makeShape("rect", { x: 20, y: 30, w: 100, h: 80, fill: { type: "solid", color: "#9c1c26" } }));
  const output = renderPageSvg(doc, doc.toSnapshot(), pageId, { includeBleed: true });
  assert.ok(output.width > 400);
  assert.ok(output.height > 600);
  assert.equal(output.cropMarks, true);
  assert.match(output.svg, /stroke="#141414"/);
  assert.match(output.svg, /#9c1c26/i);
  const scale = safeRasterScale(10_000, 10_000, 300);
  assert.equal(Math.round(10_000 * scale), 6_000);
  assert.ok(10_000 * 10_000 * scale * scale <= 36_000_000);
  doc.destroy();
});

test("IndexedDB design storage survives close and reopen", async () => {
  const id = await createDesign({ title: "Local persistence test" });
  let opened = null;
  let copied = null;
  let duplicateId = null;
  try {
    opened = await openDesign(id);
    assert.ok(opened);
    const pageId = opened.doc.snapshot.pageOrder[0];
    opened.doc.addElement(pageId, makeShape("rect", { x: 12, y: 18, w: 90, h: 50 }));
    await opened.doc.addAsset({ id: "local-image", mime: "image/png", width: 2, height: 2, name: "local.png", bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) });
    opened.doc.setMeta({ title: "Saved offline" });
    await opened.close();
    opened = null;

    opened = await openDesign(id);
    assert.ok(opened);
    assert.equal(opened.doc.snapshot.meta.title, "Saved offline");
    assert.equal(Object.keys(opened.doc.snapshot.elements).length, 1);
    assert.equal(opened.doc.snapshot.pageOrder.length, 1);
    assert.deepEqual(Array.from(opened.doc.getAsset("local-image").bytes), [137, 80, 78, 71, 1, 2, 3]);
    assert.equal(Object.hasOwn(opened.doc.assets.get("local-image"), "bytes"), false);
    await opened.close();
    opened = null;

    duplicateId = await duplicateDesign(id);
    assert.ok(duplicateId);
    copied = await openDesign(duplicateId);
    assert.ok(copied);
    assert.equal(copied.doc.snapshot.meta.title, "Saved offline copy");
    assert.deepEqual(Array.from(copied.doc.getAsset("local-image").bytes), [137, 80, 78, 71, 1, 2, 3]);
  } finally {
    if (opened) await opened.close();
    if (copied) await copied.close();
    if (duplicateId) await deleteDesign(duplicateId);
    await deleteDesign(id);
  }
});

test("project backup round-trips local document data and image bytes", async () => {
  const source = blankDesign();
  const target = blankDesign();
  const targetId = target.doc.snapshot.meta.id;
  const sourceSession = new EditorSession(source.doc);
  const targetSession = new EditorSession(target.doc);
  const assetId = newId();
  const assetBytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  source.doc.addAsset({ id: assetId, mime: "image/png", width: 2, height: 2, name: "local.png", bytes: assetBytes });
  source.doc.addElement(source.pageId, makeImage({ x: 8, y: 9, w: 80, h: 45, assetId, name: "local.png" }));
  source.doc.setMeta({ title: "Portable backup" });

  const originalDocument = globalThis.document;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalSetTimeout = globalThis.setTimeout;
  let backupBlob;
  globalThis.document = { body: { appendChild() {} }, createElement: () => ({ click() {}, remove() {}, set href(value) { this.url = value; }, set download(value) { this.filename = value; } }) };
  URL.createObjectURL = (blob) => { backupBlob = blob; return "blob:editor-test"; };
  URL.revokeObjectURL = () => {};
  globalThis.setTimeout = (callback) => { callback(); return 0; };
  try {
    downloadDesignJson(source.doc);
    assert.ok(backupBlob);
    const file = new File([await backupBlob.text()], "backup.rekaluna.json", { type: "application/json" });
    await loadDesignFile(file, targetSession);
    assert.equal(target.doc.snapshot.meta.id, targetId);
    assert.equal(Object.hasOwn(target.doc.assets.get(assetId), "bytes"), false);
    assert.equal(target.doc.snapshot.meta.title, "Portable backup");
    assert.equal(Object.keys(target.doc.snapshot.elements).length, 1);
    assert.equal(Object.values(target.doc.snapshot.elements)[0].assetId, assetId);
    assert.deepEqual(Array.from(target.doc.getAsset(assetId).bytes), Array.from(assetBytes));
  } finally {
    globalThis.document = originalDocument;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    globalThis.setTimeout = originalSetTimeout;
    sourceSession.dispose();
    targetSession.dispose();
    source.doc.destroy();
    target.doc.destroy();
  }
});
