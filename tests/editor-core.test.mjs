import test from "node:test";
import assert from "node:assert/strict";
import {
  COALESCE_MS,
  EditorHistory,
  marqueeHits,
  normalizeZ,
  previewScaleFor,
  resizeBox,
  snapAxis,
  TRUE_SIZE_SCALE,
} from "../src/features/quickprint/editorCore.ts";

// ---------------------------------------------------------------- history

test("history restores state AND selection on undo/redo", () => {
  const history = new EditorHistory();
  history.push(["a"], ["a"]);            // state before adding "b"
  const back = history.undo(["a", "b"], ["b"]);
  assert.deepEqual(back?.state, ["a"]);
  assert.deepEqual(back?.selection, ["a"]);
  const forward = history.redo(["a"], ["a"]);
  assert.deepEqual(forward?.state, ["a", "b"]);
  assert.deepEqual(forward?.selection, ["b"]);
  assert.equal(history.canUndo, true);
  assert.equal(history.canRedo, false);
});

test("history coalesces rapid same-key changes into one step", () => {
  let time = 1000;
  const history = new EditorHistory(60, () => time);
  history.push("before-1", [], "width:obj1");
  time += 50;
  history.push("before-2", [], "width:obj1"); // slider tick: coalesced away
  time += 50;
  history.push("before-3", [], "width:obj1");
  const back = history.undo("after", []);
  assert.equal(back?.state, "before-1"); // one undo returns to before the drag
  assert.equal(history.canUndo, false);
});

test("history separates different keys and time gaps", () => {
  let time = 1000;
  const history = new EditorHistory(60, () => time);
  history.push("s1", [], "width:obj1");
  time += 50;
  history.push("s2", [], "height:obj1"); // different key → new step
  time += 50;
  history.push("s3", [], "width:obj1");  // same key but not the top entry → new step
  time += COALESCE_MS + 10;
  history.push("s4", [], "width:obj1");  // gap too large → new step
  assert.equal(history.undo("now", [])?.state, "s4");
  assert.equal(history.undo("now", [])?.state, "s3");
  assert.equal(history.undo("now", [])?.state, "s2");
  assert.equal(history.undo("now", [])?.state, "s1");
});

test("history push clears the redo branch", () => {
  const history = new EditorHistory();
  history.push("s1", []);
  history.undo("s2", []);
  assert.equal(history.canRedo, true);
  history.push("s3", []);
  assert.equal(history.canRedo, false);
});

// ---------------------------------------------------------------- resize

const bounds = { width: 210, height: 297 };
const box = (over = {}) => ({ x: 20, y: 30, width: 100, height: 50, rotation: 0, ...over });

test("resize: se handle grows from a fixed top-left when upright", () => {
  const result = resizeBox("se", box(), 20, 10, { lockAspect: false, bounds });
  assert.deepEqual(result, { x: 20, y: 30, width: 120, height: 60, rotation: 0 });
});

test("resize: nw handle anchors the bottom-right corner", () => {
  // Dragging the nw handle INTO the box shrinks it; the bottom-right stays put.
  const result = resizeBox("nw", box(), 10, 5, { lockAspect: false, bounds });
  assert.equal(result.x + result.width, 120);
  assert.equal(result.y + result.height, 80);
  assert.equal(result.width, 90);
  assert.equal(result.height, 45);
});

test("resize: handle drags follow the object's local axes when rotated 90°", () => {
  const rotated = box({ rotation: 90 });
  // The "e" edge of a 90°-rotated box faces page-down; dragging down grows width.
  const result = resizeBox("e", rotated, 0, 20, { lockAspect: false, bounds });
  assert.equal(result.width, 120);
  assert.equal(result.height, 50);
  // Dragging sideways (page +x) maps to local -y: the "e" handle must not react.
  const inert = resizeBox("e", rotated, 15, 0, { lockAspect: false, bounds });
  assert.equal(inert.width, 100);
});

test("resize: aspect lock keeps the ratio and anchors the opposite corner", () => {
  const result = resizeBox("se", box(), 20, 2, { lockAspect: true, bounds });
  assert.equal(result.width, 120);
  assert.equal(result.height, 60); // 2:1 preserved
  assert.equal(result.x, 20);
  assert.equal(result.y, 30); // top-left anchored
});

test("resize: aspect lock on the e handle keeps the left edge centered", () => {
  const result = resizeBox("e", box(), 20, 0, { lockAspect: true, bounds });
  assert.equal(result.width, 120);
  assert.equal(result.height, 60);
  // left edge center (x, y + h/2) stays put: 20 + 25 = 20 + 30 + (60-50)/2 → y = 25
  assert.equal(result.x, 20);
  assert.equal(result.y + result.height / 2, 55);
});

test("resize: opposite corner stays fixed at an angle", () => {
  const rotated = box({ x: 60, y: 80, rotation: 30 });
  const result = resizeBox("nw", rotated, -6, 3, { lockAspect: false, bounds });
  const cornerOf = (b) => {
    const rad = (b.rotation * Math.PI) / 180;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const rx = b.width / 2;
    const ry = b.height / 2;
    return {
      x: cx + rx * Math.cos(rad) - ry * Math.sin(rad),
      y: cy + rx * Math.sin(rad) + ry * Math.cos(rad),
    };
  };
  const before = cornerOf(rotated);
  const after = cornerOf(result);
  assert.ok(Math.abs(before.x - after.x) < 1e-9);
  assert.ok(Math.abs(before.y - after.y) < 1e-9);
});

test("resize: min size and page bounds are respected when upright", () => {
  // Shrinking past the minimum from the nw handle stops at 8 mm.
  const tiny = resizeBox("nw", box({ x: 0, y: 0, width: 12, height: 12 }), 50, 50, { lockAspect: false, bounds });
  assert.equal(tiny.width, 8);
  assert.equal(tiny.height, 8);
  const edge = resizeBox("se", box({ x: 190, y: 280 }), 50, 50, { lockAspect: false, bounds });
  assert.ok(edge.x + edge.width <= bounds.width);
  assert.ok(edge.y + edge.height <= bounds.height);
});

// ---------------------------------------------------------------- zoom

test("zoom: fit mode fits both dimensions with padding", () => {
  const scale = previewScaleFor("fit", { width: 800, height: 600 }, { width: 210, height: 297 }, 56);
  assert.ok(Math.abs(scale - (600 - 56) / 297) < 1e-9); // height is the constraint
});

test("zoom: numeric mode is a fraction of true print size", () => {
  assert.equal(previewScaleFor(1, { width: 800, height: 600 }, { width: 210, height: 297 }), TRUE_SIZE_SCALE);
  assert.equal(previewScaleFor(0.5, { width: 800, height: 600 }, { width: 210, height: 297 }), TRUE_SIZE_SCALE / 2);
});

// ---------------------------------------------------------------- snap + marquee + z

test("snap: page center and neighbors attract within threshold and clamp at edges", () => {
  const others = [{ id: "b", x: 100, y: 0, width: 40, height: 40 }];
  const centered = snapAxis(55, 100, "x", "a", others, 210);
  assert.equal(centered.guide, 105); // page center
  const neighbor = snapAxis(98, 20, "x", "a", others, 210);
  assert.equal(neighbor.value, 100); // aligns to neighbor left edge
  const clamped = snapAxis(-12, 20, "x", "a", others, 210);
  assert.equal(clamped.value, 0);
});

test("marquee: intersects by area, not containment", () => {
  const hits = marqueeHits(
    [
      { id: "in", x: 10, y: 10, width: 10, height: 10, rotation: 0 },
      { id: "partial", x: 55, y: 55, width: 20, height: 20, rotation: 0 },
      { id: "out", x: 200, y: 200, width: 5, height: 5, rotation: 0 },
    ],
    { x: 0, y: 0, width: 60, height: 60 },
  );
  assert.deepEqual(hits.sort(), ["in", "partial"]);
});

test("normalizeZ: unique gapless z-order, topmost highest", () => {
  const normalized = normalizeZ([
    { id: "a", zIndex: 5 },
    { id: "b", zIndex: 5 },
    { id: "c", zIndex: 9 },
  ]);
  const byId = Object.fromEntries(normalized.map((item) => [item.id, item.zIndex]));
  assert.equal(byId.c, 3);
  assert.equal(byId.a + byId.b, 3); // one is 1, the other 2
  assert.equal(new Set(normalized.map((item) => item.zIndex)).size, 3);
});
