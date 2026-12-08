import test from "node:test";
import assert from "node:assert/strict";
import { estimateJobPages, paperMm, toJobObjects } from "../src/lib/queue-model.ts";

const photoSheet = (photos, perPage = 4) => ({
  source: {
    kind: "photo-sheet",
    config: {
      paper: "A4",
      orientation: "portrait",
      perPage,
      gap: 2,
      borderMm: 0,
      fit: "fit",
      cutLines: true,
      autoRotate: true,
      originalPdfSize: false,
    },
    photos,
  },
});

const photo = () => ({ width: 3000, height: 2000, name: "p.jpg" });
const pdfPage = () => ({ width: 595, height: 842, name: "doc.pdf", pdfPage: 1 });

test("quick-print jobs are always one page", () => {
  assert.equal(estimateJobPages({ source: { kind: "quick-print", config: { paper: "A4", orientation: "portrait", margin: 10, background: "#fff" }, objects: [] } }), 1);
});

test("photo-sheet pages fill up to perPage and overflow to a new sheet", () => {
  assert.equal(estimateJobPages(photoSheet([photo(), photo(), photo()], 4)), 1);
  assert.equal(estimateJobPages(photoSheet([photo(), photo(), photo(), photo()], 4)), 1);
  assert.equal(estimateJobPages(photoSheet([photo(), photo(), photo(), photo(), photo()], 4)), 2);
  assert.equal(estimateJobPages(photoSheet([], 4)), 0);
});

test("each PDF page breaks the photo run and gets its own sheet", () => {
  // 2 photos (sheet 1), PDF page (sheet 2), 1 photo (sheet 3)
  assert.equal(estimateJobPages(photoSheet([photo(), photo(), pdfPage(), photo()], 4)), 3);
  // consecutive PDF pages each take a sheet
  assert.equal(estimateJobPages(photoSheet([pdfPage(), pdfPage()], 4)), 2);
});

test("paperMm returns known sizes with A4 fallback", () => {
  assert.deepEqual(paperMm("A4"), { label: "A4", width: 210, height: 297 });
  assert.deepEqual(paperMm("4R"), { label: "4R", width: 102, height: 152 });
  assert.equal(paperMm("unknown-paper").width, 210);
});

test("toJobObjects drops editor-only fields", () => {
  const [job] = toJobObjects([
    {
      id: "obj-1",
      lockAspect: true,
      kind: "image",
      src: "data:x",
      name: "a.jpg",
      naturalWidth: 100,
      naturalHeight: 80,
      x: 1,
      y: 2,
      width: 30,
      height: 40,
      rotation: 90,
      shape: "square",
      fit: "cover",
      cropScale: 1.2,
      cropX: 10,
      cropY: 20,
      zIndex: 3,
    },
  ]);
  assert.equal(job.rotation, 90);
  assert.equal("id" in job, false);
  assert.equal("lockAspect" in job, false);
});
