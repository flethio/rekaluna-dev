import assert from "node:assert/strict";
import test from "node:test";

import { buildPdf, jpegDimensions } from "../src/features/quickprint/photoSheetPdf.ts";
import { buildZip, crc32 } from "../src/features/quickprint/photoSheetZip.ts";

// Minimal JPEG: SOI + SOF0 (256 x 128) + EOI. Enough for the dimension parser.
const jpegHeader = new Uint8Array([
  0xff, 0xd8,
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x00, 0x00, 0x80, 0x01, 0x01, 0x11, 0x00,
  0xff, 0xd9,
]);
const fakeJpeg = new Uint8Array([...jpegHeader, ...new Uint8Array(64).fill(0xab)]);

function asciiOf(bytes) {
  return Buffer.from(bytes).toString("latin1");
}

test("jpegDimensions reads the SOF marker", () => {
  assert.deepEqual(jpegDimensions(jpegHeader), { width: 128, height: 256 });
  assert.throws(() => jpegDimensions(new Uint8Array([1, 2, 3, 4])));
});

test("buildPdf produces a valid document skeleton with exact physical page sizes", () => {
  const pdf = buildPdf([
    { jpeg: fakeJpeg, widthMm: 210, heightMm: 297, widthPx: 128, heightPx: 256 },
    { jpeg: fakeJpeg, widthMm: 297, heightMm: 210, widthPx: 128, heightPx: 256 },
  ]);
  const text = asciiOf(pdf);

  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.endsWith("%%EOF\n"));
  assert.match(text, /\/Count 2/);
  assert.equal((text.match(/\/Type \/Page /g) ?? []).length, 2);
  // A4 portrait = 595.28 x 841.89 pt; second page is landscape.
  assert.match(text, /\/MediaBox \[0 0 595\.28 841\.89\]/);
  assert.match(text, /\/MediaBox \[0 0 841\.89 595\.28\]/);
  assert.match(text, /\/Filter \/DCTDecode/);
  assert.match(text, /\/Width 128 \/Height 256/);

  // startxref must point at the xref table.
  const startxref = Number(text.match(/startxref\n(\d+)\n%%EOF/)?.[1]);
  assert.ok(Number.isInteger(startxref) && startxref > 0);
  assert.equal(text.slice(startxref, startxref + 4), "xref");

  // Every xref entry must point at its object.
  const offsets = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
  assert.equal(offsets.length, 8); // 1 catalog + 1 pages + 2 * 3 page objects
  for (const offset of offsets) {
    assert.match(text.slice(offset, offset + 12), /^\d+ 0 obj/);
  }
});

test("buildPdf sizes photo-paper sheets in points", () => {
  // 4R = 102 x 152 mm -> 289.13 x 430.87 pt
  const pdf = buildPdf([{ jpeg: fakeJpeg, widthMm: 102, heightMm: 152, widthPx: 128, heightPx: 256 }]);
  const text = asciiOf(pdf);
  assert.match(text, /\/MediaBox \[0 0 289\.13 430\.87\]/);
});

test("buildPdf reads pixel size from the JPEG when not provided", () => {
  const pdf = buildPdf([{ jpeg: fakeJpeg, widthMm: 210, heightMm: 297 }]);
  assert.match(asciiOf(pdf), /\/Width 128 \/Height 256/);
});

test("buildPdf rejects empty documents", () => {
  assert.throws(() => buildPdf([]));
});

test("crc32 matches the standard checksum", () => {
  assert.equal(crc32(new TextEncoder().encode("hello")), 0x3610a686);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test("buildZip writes local headers, a central directory, and an EOCD record", () => {
  const entries = [
    { name: "photo-sheet-page-1.jpg", bytes: new Uint8Array([1, 2, 3, 4, 5]) },
    { name: "photo-sheet-page-2.jpg", bytes: new Uint8Array([9, 8, 7]) },
  ];
  const zip = buildZip(entries, new Date("2026-01-02T03:04:06Z"));
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

  assert.equal(view.getUint32(0, true), 0x04034b50); // local file header
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50); // end of central directory
  assert.equal(view.getUint16(eocdOffset + 10, true), 2); // entry count

  const text = asciiOf(zip);
  assert.ok(text.includes("photo-sheet-page-1.jpg"));
  assert.ok(text.includes("photo-sheet-page-2.jpg"));
  assert.equal((text.match(/PK\x01\x02/g) ?? []).length, 2); // two central records

  // Stored (uncompressed) payload stays byte-identical at its data offset.
  const firstDataOffset = 30 + entries[0].name.length;
  assert.deepEqual([...zip.slice(firstDataOffset, firstDataOffset + 5)], [1, 2, 3, 4, 5]);
});

test("buildZip rejects empty archives", () => {
  assert.throws(() => buildZip([]));
});
