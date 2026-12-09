import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server;
let resizeSnapshot;
let scaleGroup;

before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
  });
  ({ resizeSnapshot } = await server.ssrLoadModule('/src/features/editor/opentempl/panels/resizeModel.ts'));
  ({ scaleGroup } = await server.ssrLoadModule('/src/features/editor/opentempl/canvas/transform.ts'));
});

after(async () => {
  await server?.close();
});

function snapshot(width, height, elements) {
  return {
    meta: { id: 'design', title: 'Resize test', width, height, unit: 'px', createdAt: 1, updatedAt: 1 },
    pageOrder: [],
    pages: {},
    elements,
  };
}

test('fit mode preserves geometry and lets the user anchor letterboxed space', () => {
  const source = snapshot(100, 100, {
    box: { id: 'box', type: 'shape', x: 10, y: 20, w: 30, h: 40, rotation: 0, opacity: 1, radius: 0, fill: { type: 'solid', color: '#fff' }, stroke: null },
  });
  const left = resizeSnapshot(source, 200, 100, () => undefined, 'fit', { x: 0, y: 0.5 });
  const center = resizeSnapshot(source, 200, 100, () => undefined, 'fit', { x: 0.5, y: 0.5 });
  const right = resizeSnapshot(source, 200, 100, () => undefined, 'fit', { x: 1, y: 0.5 });

  assert.deepEqual([left.elements.box.x, center.elements.box.x, right.elements.box.x], [10, 60, 110]);
  assert.deepEqual([center.elements.box.y, center.elements.box.w, center.elements.box.h], [20, 30, 40]);
  assert.equal(source.elements.box.x, 10, 'the original snapshot remains untouched');
});

test('stretch mode scales each axis and scales visual styles with their area', () => {
  const source = snapshot(100, 100, {
    box: {
      id: 'box', type: 'shape', x: 10, y: 20, w: 30, h: 40, rotation: 0, opacity: 1,
      radius: 6, fill: { type: 'pattern', kind: 'dots', color: '#000', background: '#fff', scale: 12 },
      stroke: { color: '#000', width: 2, dash: 'solid' },
      shadow: { x: 1, y: 3, blur: 4, color: '#000' },
    },
  });
  const resized = resizeSnapshot(source, 400, 100, () => undefined, 'stretch');
  const box = resized.elements.box;

  assert.deepEqual([box.x, box.y, box.w, box.h], [40, 20, 120, 40]);
  assert.equal(box.radius, 12);
  assert.equal(box.stroke.width, 4);
  assert.equal(box.fill.scale, 24);
  assert.deepEqual([box.shadow.x, box.shadow.y, box.shadow.blur], [2, 6, 8]);
});

test('page-covering images fill the new canvas and keep their crop focus', () => {
  const source = snapshot(100, 100, {
    photo: {
      id: 'photo', type: 'image', assetId: 'asset', x: 0, y: 0, w: 100, h: 100, rotation: 0,
      opacity: 1, radius: 0, crop: { x: 0.1, y: 0, w: 0.8, h: 1 }, filters: {}, mask: null, border: null,
    },
  });
  const resized = resizeSnapshot(source, 100, 200, () => ({ width: 200, height: 100 }), 'stretch');
  const photo = resized.elements.photo;

  assert.deepEqual([photo.x, photo.y, photo.w, photo.h], [0, 0, 100, 200]);
  assert.ok(Math.abs(photo.crop.x - 0.375) < 1e-8);
  assert.equal(photo.crop.y, 0);
  assert.ok(Math.abs(photo.crop.w - 0.25) < 1e-8);
  assert.equal(photo.crop.h, 1);
});

test('group resizing scales strokes, patterns, shadows and drawn path weights', () => {
  const shape = {
    id: 'shape', type: 'shape', x: 10, y: 10, w: 20, h: 20, rotation: 0, opacity: 1,
    radius: 4, fill: { type: 'pattern', kind: 'grid', color: '#000', background: '#fff', scale: 8 },
    stroke: { color: '#000', width: 1, dash: 'solid' },
    shadow: { x: 1, y: 2, blur: 3, color: '#000' },
  };
  const draw = { id: 'draw', type: 'draw', x: 50, y: 10, w: 20, h: 20, rotation: 0, opacity: 1, paths: [{ d: 'M0 0', color: '#000', width: 2, tool: 'pen' }], w0: 20, h0: 20 };
  const patches = scaleGroup([shape, draw], { x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 200, h: 200 });

  assert.equal(patches.shape.stroke.width, 2);
  assert.equal(patches.shape.fill.scale, 16);
  assert.deepEqual([patches.shape.shadow.x, patches.shape.shadow.y, patches.shape.shadow.blur], [2, 4, 6]);
  assert.equal(patches.draw.paths[0].width, 4);
});

test('resize rejects invalid dimensions rather than propagating NaN geometry', () => {
  const source = snapshot(100, 100, {});
  assert.throws(() => resizeSnapshot(source, Number.NaN, 100, () => undefined), RangeError);
  assert.throws(() => resizeSnapshot(source, 0, 100, () => undefined), RangeError);
});
