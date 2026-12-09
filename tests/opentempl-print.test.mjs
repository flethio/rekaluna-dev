import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { createServer } from "vite";

let server;
let printLayout;

async function loadPrintLayout() {
  if (!server) {
    server = await createServer({
      configFile: false,
      root: process.cwd(),
      appType: "custom",
      logLevel: "silent",
      server: { middlewareMode: true },
    });
  }
  printLayout ??= await server.ssrLoadModule("/src/features/editor/opentempl/export/print-layout.ts");
  return printLayout;
}

after(async () => {
  await server?.close();
});

test("print setup fits pages to the selected paper with safe margins", async () => {
  const { resolvePrintLayout } = await loadPrintLayout();
  const layout = resolvePrintLayout(794, 1123, {
    paper: "A4",
    orientation: "auto",
    scaling: "fit",
    marginsMm: 5,
    autoRotate: true,
  });

  assert.equal(layout.pageWidthMm, 210);
  assert.equal(layout.pageHeightMm, 297);
  assert.equal(layout.rotated, false);
  assert.ok(layout.imageLeftMm >= 5);
  assert.ok(layout.imageTopMm >= 5);
  assert.ok(layout.imageLeftMm + layout.imageWidthMm <= 205);
  assert.ok(layout.imageTopMm + layout.imageHeightMm <= 292);
});

test("print setup auto-orients paper and can rotate a page to fit a forced orientation", async () => {
  const { resolvePrintLayout } = await loadPrintLayout();
  const landscape = resolvePrintLayout(1123, 794, {
    paper: "A4",
    orientation: "auto",
    scaling: "fit",
    marginsMm: 5,
    autoRotate: true,
  });
  assert.equal(landscape.pageWidthMm, 297);
  assert.equal(landscape.pageHeightMm, 210);
  assert.equal(landscape.rotated, false);

  const forcedPortrait = resolvePrintLayout(1123, 794, {
    paper: "A4",
    orientation: "portrait",
    scaling: "fit",
    marginsMm: 5,
    autoRotate: true,
  });
  assert.equal(forcedPortrait.pageWidthMm, 210);
  assert.equal(forcedPortrait.pageHeightMm, 297);
  assert.equal(forcedPortrait.rotated, true);
  assert.ok(forcedPortrait.imageWidthMm <= 200);
  assert.ok(forcedPortrait.imageHeightMm <= 287);
});

test("actual-size print preserves document dimensions and export exposes print controls", async () => {
  const { resolvePrintLayout } = await loadPrintLayout();
  const layout = resolvePrintLayout(794, 1123, {
    paper: "design",
    orientation: "auto",
    scaling: "actual",
    marginsMm: 0,
    autoRotate: false,
  });
  assert.equal(layout.scale, 1);
  assert.equal(layout.imageWidthMm, layout.designWidthMm);
  assert.equal(layout.imageHeightMm, layout.designHeightMm);

  const [main, dialog, print] = await Promise.all([
    readFile("src/main.tsx", "utf8"),
    readFile("src/features/editor/opentempl/chrome/ExportDialog.tsx", "utf8"),
    readFile("src/features/editor/opentempl/export/print.ts", "utf8"),
  ]);
  assert.match(main, /path="\/" element={<Navigate to="\/editor" replace \/>}/);
  assert.match(main, /path=\{QUICK_PRINT_PATH\} element=\{<QuickPrintPage \/>\}/);
  assert.doesNotMatch(main, /path="\/print"/);
  assert.match(dialog, /Print setup/);
  assert.match(dialog, /printSelectedPages/);
  assert.match(print, /pageSvg\(/);
  assert.match(print, /printWindow\.print\(\)/);
});
