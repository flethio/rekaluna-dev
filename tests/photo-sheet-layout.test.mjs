import assert from "node:assert/strict";
import test from "node:test";

import {
  PAPER_SIZES,
  clampBorder,
  clampGap,
  clampPerPage,
  computeSlots,
  fitPhoto,
  gridFor,
  paperSize,
  sheetMargin,
  sheetSize,
  shouldRotate,
} from "../src/features/quickprint/photoSheetLayout.ts";

test("paper sizes use true physical millimeter dimensions", () => {
  const byId = new Map(PAPER_SIZES.map((paper) => [paper.id, paper]));
  assert.deepEqual([byId.get("A3")?.width, byId.get("A3")?.height], [297, 420]);
  assert.deepEqual([byId.get("A4")?.width, byId.get("A4")?.height], [210, 297]);
  assert.deepEqual([byId.get("A5")?.width, byId.get("A5")?.height], [148, 210]);
  assert.deepEqual([byId.get("Letter")?.width, byId.get("Letter")?.height], [215.9, 279.4]);
  assert.deepEqual([byId.get("Legal")?.width, byId.get("Legal")?.height], [215.9, 355.6]);
  // Photo-lab R series
  assert.deepEqual([byId.get("2R")?.width, byId.get("2R")?.height], [64, 89]);
  assert.deepEqual([byId.get("3R")?.width, byId.get("3R")?.height], [89, 127]);
  assert.deepEqual([byId.get("4R")?.width, byId.get("4R")?.height], [102, 152]);
  assert.deepEqual([byId.get("5R")?.width, byId.get("5R")?.height], [127, 178]);
  assert.deepEqual([byId.get("6R")?.width, byId.get("6R")?.height], [152, 203]);
  assert.deepEqual([byId.get("8R")?.width, byId.get("8R")?.height], [203, 254]);
  assert.deepEqual([byId.get("10R")?.width, byId.get("10R")?.height], [254, 305]);
  assert.deepEqual([byId.get("11R")?.width, byId.get("11R")?.height], [279, 356]);
  assert.deepEqual([byId.get("12R")?.width, byId.get("12R")?.height], [305, 381]);
});

test("legacy photo paper ids migrate to the R series", () => {
  assert.equal(paperSize("4x6").id, "4R");
  assert.equal(paperSize("5x7").id, "5R");
  assert.equal(paperSize("6x8").id, "6R");
  assert.equal(paperSize("8x10").id, "8R");
  assert.equal(paperSize("unknown").id, "A4");
});

test("orientation swaps the sheet dimensions", () => {
  assert.deepEqual(sheetSize("A4", "portrait"), { widthMm: 210, heightMm: 297 });
  assert.deepEqual(sheetSize("A4", "landscape"), { widthMm: 297, heightMm: 210 });
});

test("grid layout matches the practical photo presets", () => {
  assert.deepEqual(gridFor(1, 210, 297), { cols: 1, rows: 1 });
  assert.deepEqual(gridFor(2, 210, 297), { cols: 1, rows: 2 });
  assert.deepEqual(gridFor(2, 297, 210), { cols: 2, rows: 1 });
  assert.deepEqual(gridFor(4, 210, 297), { cols: 2, rows: 2 });
  assert.deepEqual(gridFor(6, 210, 297), { cols: 2, rows: 3 });
  assert.deepEqual(gridFor(6, 297, 210), { cols: 3, rows: 2 });
  assert.deepEqual(gridFor(8, 210, 297), { cols: 2, rows: 4 });
  assert.deepEqual(gridFor(9, 210, 297), { cols: 3, rows: 3 });
  assert.deepEqual(gridFor(12, 210, 297), { cols: 3, rows: 4 });
  assert.deepEqual(gridFor(12, 297, 210), { cols: 4, rows: 3 });
  assert.deepEqual(gridFor(16, 210, 297), { cols: 4, rows: 4 });
});

test("custom counts always get enough grid slots", () => {
  for (const count of [3, 5, 7, 10, 11, 13, 20, 30]) {
    for (const [w, h] of [[210, 297], [297, 210], [64, 89]]) {
      const { cols, rows } = gridFor(count, w, h);
      assert.ok(cols * rows >= count, `${count} on ${w}x${h} needs ${count} slots, got ${cols * rows}`);
      assert.ok(cols >= 1 && rows >= 1);
    }
  }
});

test("clamps keep per-page, gap, and margin inside sane ranges", () => {
  assert.equal(clampPerPage(0), 1);
  assert.equal(clampPerPage(999), 30);
  assert.equal(clampPerPage(4.6), 5);
  assert.equal(clampGap(-5), 0);
  assert.equal(clampGap(25), 20);
  assert.equal(sheetMargin(210, 297), 5);
  assert.ok(sheetMargin(64, 89) < 5);
});

test("extreme gaps and borders never destroy the cells", () => {
  // 30 photos on 2R paper with a 20 mm gap request: cells must stay positive.
  const { cols, rows } = gridFor(30, 64, 89);
  const layout = computeSlots({ widthMm: 64, heightMm: 89 }, cols, rows, 20);
  assert.ok(layout.gapMm < 20);
  for (const slot of layout.slots) {
    assert.ok(slot.w > 0 && slot.h > 0);
  }
  // A border larger than the slot is clamped inside it.
  const tiny = { x: 0, y: 0, w: 4, h: 6 };
  assert.ok(clampBorder(4, tiny) < 2);
  assert.ok(clampBorder(4, tiny) > 0);
  assert.equal(clampBorder(0, tiny), 0);
  assert.equal(clampBorder(2, { x: 0, y: 0, w: 100, h: 80 }), 2);
});

test("slot rectangles respect margin, gap, and sheet bounds", () => {
  const size = { widthMm: 210, heightMm: 297 };
  const layout = computeSlots(size, 2, 2, 3);
  assert.equal(layout.slots.length, 4);
  const margin = sheetMargin(210, 297);
  assert.equal(layout.marginMm, margin);
  for (const slot of layout.slots) {
    assert.ok(slot.x >= margin - 1e-9);
    assert.ok(slot.y >= margin - 1e-9);
    assert.ok(slot.x + slot.w <= size.widthMm - margin + 1e-9);
    assert.ok(slot.y + slot.h <= size.heightMm - margin + 1e-9);
    assert.ok(slot.w > 0 && slot.h > 0);
  }
  // Horizontal gap between columns
  const [topLeft, topRight] = layout.slots;
  assert.ok(Math.abs(topRight.x - (topLeft.x + topLeft.w) - 3) < 1e-9);
  // Vertical gap between rows
  const bottomLeft = layout.slots[2];
  assert.ok(Math.abs(bottomLeft.y - (topLeft.y + topLeft.h) - 3) < 1e-9);
});

test("fit keeps the whole photo; crop fills the area without distortion", () => {
  const area = { x: 10, y: 20, w: 100, h: 50 };
  const image = { width: 200, height: 200 };

  const fit = fitPhoto(image, area, "fit", false);
  assert.equal(fit.sx, 0);
  assert.equal(fit.sw, 200);
  assert.ok(Math.abs(fit.dw - 50) < 1e-9); // limited by height
  assert.ok(Math.abs(fit.dh - 50) < 1e-9);
  assert.ok(Math.abs(fit.cx - 60) < 1e-9);
  assert.ok(Math.abs(fit.cy - 45) < 1e-9);

  const crop = fitPhoto(image, area, "crop", false);
  assert.ok(Math.abs(crop.dw - 100) < 1e-9);
  assert.ok(Math.abs(crop.dh - 50) < 1e-9);
  assert.ok(Math.abs(crop.sw - 200) < 1e-9); // square source covers 2:1 at full width
  assert.ok(Math.abs(crop.sh - 100) < 1e-9); // height trimmed
  assert.ok(Math.abs(crop.sy - 50) < 1e-9); // centered crop
});

test("auto-rotate turns photos that fit the slot better sideways", () => {
  // Tall photo in a wide slot -> rotate
  assert.equal(shouldRotate({ width: 100, height: 200 }, 200, 100, true), true);
  // Same photo in a tall slot -> keep
  assert.equal(shouldRotate({ width: 100, height: 200 }, 100, 200, true), false);
  // Disabled -> never rotate
  assert.equal(shouldRotate({ width: 100, height: 200 }, 200, 100, false), false);
});
