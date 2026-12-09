import type { DesignDoc } from "../doc/design";
import type { DesignSnapshot, Id } from "../doc/types";
import { pxToMm, pxToPt } from "../print/units";
import { canvasToBlob, rasterizePage, renderPageSvg, safeRasterScale } from "./render";

export type RasterFormat = "png" | "jpg";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function safeFileName(title: string) {
  return (title || "Untitled print design").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "print-design";
}

export async function exportRaster(
  doc: DesignDoc,
  snapshot: DesignSnapshot,
  pageId: Id,
  options: { format: RasterFormat; dpi: number; includeBleed: boolean },
) {
  const rendered = renderPageSvg(doc, snapshot, pageId, { includeBleed: options.includeBleed });
  const { canvas, scale } = await rasterizePage(rendered, options.dpi, options.format === "jpg" ? "#FFFFFF" : undefined);
  const blob = await canvasToBlob(canvas, options.format === "jpg" ? "image/jpeg" : "image/png", options.format === "jpg" ? 0.94 : undefined);
  const pageNumber = snapshot.pageOrder.indexOf(pageId) + 1;
  const suffix = snapshot.pageOrder.length > 1 ? `-page-${pageNumber}` : "";
  downloadBlob(blob, `${safeFileName(snapshot.meta.title)}${suffix}.${options.format}`);
  return { scale, width: canvas.width, height: canvas.height };
}

export async function exportPdf(
  doc: DesignDoc,
  snapshot: DesignSnapshot,
  options: { pageIds?: Id[]; dpi?: number; includeBleed?: boolean; onProgress?: (done: number, total: number) => void } = {},
) {
  const { jsPDF } = await import("jspdf");
  const pageIds = (options.pageIds?.length ? options.pageIds : snapshot.pageOrder).filter((id) => !!snapshot.pages[id]);
  if (!pageIds.length) throw new Error("This design has no pages to export.");
  const dpi = options.dpi ?? 300;
  const renderedPages = pageIds.map((pageId) => renderPageSvg(doc, snapshot, pageId, { includeBleed: options.includeBleed }));
  const first = renderedPages[0];
  const firstWidthPt = pxToPt(first.width);
  const firstHeightPt = pxToPt(first.height);
  const pdf = new jsPDF({
    orientation: firstWidthPt > firstHeightPt ? "landscape" : "portrait",
    unit: "pt",
    format: [firstWidthPt, firstHeightPt],
    compress: true,
    putOnlyUsedFonts: true,
  });
  let reducedResolution = false;
  for (let index = 0; index < pageIds.length; index++) {
    const rendered = renderedPages[index];
    const widthPt = pxToPt(rendered.width);
    const heightPt = pxToPt(rendered.height);
    if (index > 0) pdf.addPage([widthPt, heightPt], widthPt > heightPt ? "landscape" : "portrait");
    const scale = safeRasterScale(rendered.width, rendered.height, dpi);
    if (scale + 0.0001 < dpi / 96) reducedResolution = true;
    const { canvas } = await rasterizePage(rendered, dpi, "#FFFFFF");
    const jpeg = await canvasToBlob(canvas, "image/jpeg", 0.94);
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    pdf.addImage(bytes, "JPEG", 0, 0, widthPt, heightPt, undefined, "FAST");
    options.onProgress?.(index + 1, pageIds.length);
  }
  downloadBlob(pdf.output("blob"), `${safeFileName(snapshot.meta.title)}.pdf`);
  return { reducedResolution };
}

export async function printDesign(doc: DesignDoc, snapshot: DesignSnapshot, pageIds = snapshot.pageOrder) {
  const pages = pageIds.filter((id) => !!snapshot.pages[id]).map((id, index) => {
    const rendered = renderPageSvg(doc, snapshot, id, { includeBleed: true });
    const widthMm = pxToMm(rendered.width);
    const heightMm = pxToMm(rendered.height);
    const name = `rekaluna-page-${index + 1}`;
    return {
      ...rendered,
      name,
      widthMm,
      heightMm,
      markup: rendered.svg.replace(/<svg([^>]*)>/, `<svg$1 style="width:100%;height:100%;display:block">`),
    };
  });
  if (!pages.length) throw new Error("This design has no pages to print.");

  const frame = document.createElement("iframe");
  frame.title = "Rekaluna print preview";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:2147483647;background:white";
  document.body.appendChild(frame);
  const printWindow = frame.contentWindow;
  const printDocument = frame.contentDocument;
  if (!printWindow || !printDocument) {
    frame.remove();
    throw new Error("The browser could not open a print surface.");
  }

  const pageRules = pages.map((page) => `@page ${page.name}{size:${page.widthMm}mm ${page.heightMm}mm;margin:0}`).join("");
  const sections = pages.map((page) => `<section class="print-page" style="page:${page.name};width:${page.widthMm}mm;height:${page.heightMm}mm">${page.markup}</section>`).join("");
  printDocument.open();
  printDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(snapshot.meta.title)}</title><style>${pageRules}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0!important;padding:0!important;background:#fff!important}.print-page{display:block;overflow:hidden;break-after:page;page-break-after:always}.print-page:last-child{break-after:auto;page-break-after:auto}@media screen{body{background:#fff}}</style></head><body>${sections}</body></html>`);
  printDocument.close();

  // Wait for local image blobs before opening the dialog. No image data is
  // uploaded; these object URLs are owned by this local document.
  await Promise.all(Array.from(doc.assets.keys()).map((id) => {
    const src = doc.assetUrl(id);
    if (!src) return Promise.resolve();
    const image = new Image();
    image.src = src;
    return typeof image.decode === "function" ? image.decode().catch(() => undefined) : new Promise<void>((resolve) => {
      image.onload = () => resolve();
      image.onerror = () => resolve();
    });
  }));
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const clean = () => window.setTimeout(() => frame.remove(), 1000);
  printWindow.addEventListener("afterprint", clean, { once: true });
  printWindow.focus();
  printWindow.print();
  window.setTimeout(() => frame.isConnected && frame.remove(), 60_000);
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
