import test from "node:test";
import assert from "node:assert/strict";
import { effectivePpi, photoSheetPreflight, quickPrintPreflight } from "../src/lib/preflight.ts";

const qpObject = (over = {}) => ({
  kind: "image",
  src: "data:x",
  name: "photo.jpg",
  naturalWidth: 2000,
  naturalHeight: 1500,
  x: 10,
  y: 10,
  width: 100,
  height: 80,
  cropScale: 1,
  ...over,
});

test("effectivePpi computes print resolution for contain and cover", () => {
  // 2000 px across 100 mm → 508 PPI (plenty sharp)
  assert.equal(Math.round(effectivePpi(2000, 1500, 100, 80, "contain")), 508);
  // cover fills the 80 mm side first: 2000 px spread over 106.7 mm
  assert.equal(Math.round(effectivePpi(2000, 1500, 100, 80, "cover")), 476);
  // crop zoom of 2 halves the effective PPI
  assert.equal(Math.round(effectivePpi(2000, 1500, 100, 80, "cover", 2)), 238);
});

test("quick-print preflight stays quiet on a clean sheet and flags real problems", () => {
  const clean = quickPrintPreflight([qpObject()], { compWidthMm: 210, compHeightMm: 297 });
  assert.equal(clean.length, 0);

  const empty = quickPrintPreflight([], { compWidthMm: 210, compHeightMm: 297 });
  assert.deepEqual(empty.map((issue) => issue.id), ["qp-empty"]);

  const issues = quickPrintPreflight(
    [
      qpObject({ kind: "frame", src: null, name: "frame" }),
      qpObject({ x: 500, y: 500 }), // fully off the page
      qpObject({ naturalWidth: 400, naturalHeight: 300, name: "low.jpg" }), // 101 PPI
    ],
    { compWidthMm: 210, compHeightMm: 297 },
  );
  const ids = issues.map((issue) => issue.id).sort();
  assert.deepEqual(ids, ["qp-frames", "qp-lowres", "qp-offpage"]);
  const lowres = issues.find((issue) => issue.id === "qp-lowres");
  assert.equal(lowres.level, "warning");
  assert.match(String(lowres.params.names), /low\.jpg/);
});

test("photo-sheet preflight reports PDF behavior and never guesses about printers", () => {
  const cell = { widthMm: 61, heightMm: 86 };
  const config = { perPage: 1, gap: 0, borderMm: 0, fit: "fit", autoRotate: true, originalPdfSize: true };

  const withPdf = photoSheetPreflight(
    [{ name: "doc.pdf", width: 595, height: 842, pdfPage: 1 }],
    config,
    cell,
  );
  assert.deepEqual(withPdf.map((issue) => issue.id), ["ps-pdf", "ps-pdf-size"]);
  assert.equal(withPdf[1].messageKey, "preflightPdfOriginal");

  const low = photoSheetPreflight(
    [{ name: "tiny.jpg", width: 300, height: 200 }],
    config,
    cell,
  );
  assert.deepEqual(low.map((issue) => issue.id), ["ps-lowres"]);

  // A sharp photo on a clean setup produces no issues.
  const sharp = photoSheetPreflight(
    [{ name: "sharp.jpg", width: 3000, height: 2000 }],
    config,
    cell,
  );
  assert.equal(sharp.length, 0);
});

test("crop mode reports how many photos will be trimmed", () => {
  const cropped = photoSheetPreflight(
    [{ name: "wide.jpg", width: 1600, height: 900 }],
    { perPage: 1, gap: 0, borderMm: 0, fit: "crop", autoRotate: true, originalPdfSize: false },
    { widthMm: 61, heightMm: 86 },
  );
  assert.ok(cropped.some((issue) => issue.id === "ps-crop" && issue.params.count === 1));
});
