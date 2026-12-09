import { renderToStaticMarkup } from "react-dom/server";
import type { DesignDoc } from "../doc/design";
import type { DesignSnapshot, Element, Id, ImageElement, Page } from "../doc/types";
import { PageView } from "../render/PageView";
import { RenderContext } from "../render/RenderContext";
import { aabb } from "../lib/geom";
import { mmToPx } from "../print/units";

export interface PageRenderOptions {
  includeBleed?: boolean;
  cropMarks?: boolean;
  idPrefix?: string;
  transparent?: boolean;
}

export interface RenderedPage {
  svg: string;
  width: number;
  height: number;
  bleedPx: number;
  slugPx: number;
  cropMarks: boolean;
}

/**
 * Page-to-SVG is shared by editor thumbnails, print preview, raster downloads,
 * PDF and the browser print window. This is the print-oriented counterpart of
 * OpenTempl's `export/render.tsx`.
 */
export function renderPageSvg(doc: DesignDoc, snapshot: DesignSnapshot, pageId: Id, options: PageRenderOptions = {}): RenderedPage {
  const page = snapshot.pages[pageId];
  if (!page) throw new Error("The requested page is missing from this design.");
  const print = page.print ?? { safeMarginMm: 5, bleedMm: 0, cropMarks: false };
  const cropMarks = options.cropMarks ?? print.cropMarks;
  const bleedPx = options.includeBleed ? mmToPx(print.bleedMm) : 0;
  const slugPx = cropMarks ? mmToPx(7) : 0;
  const pageForRender: Page = options.transparent
    ? { ...page, background: { type: "solid", color: "transparent" } }
    : page;
  const elements = bleedPx > 0 ? extendIntoBleed(page, snapshot.elements, snapshot.meta.width, snapshot.meta.height, bleedPx) : snapshot.elements;
  const markup = renderToStaticMarkup(
    <RenderContext.Provider value={{
      assetUrl: (id) => doc.assetUrl(id),
      assetSize: (id) => {
        const asset = doc.getAsset(id);
        return asset ? { width: asset.width, height: asset.height } : undefined;
      },
      fontsVersion: 0,
      mode: "export",
      idPrefix: options.idPrefix ?? `export-${pageId}-`,
    }}>
      <PageView
        page={pageForRender}
        elements={elements}
        width={snapshot.meta.width}
        height={snapshot.meta.height}
        print={{ bleedPx, slugPx, cropMarks }}
      />
    </RenderContext.Provider>,
  );
  return {
    svg: markup,
    width: snapshot.meta.width + 2 * (bleedPx + slugPx),
    height: snapshot.meta.height + 2 * (bleedPx + slugPx),
    bleedPx,
    slugPx,
    cropMarks,
  };
}

export async function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    image.src = url;
    if (typeof image.decode === "function") await image.decode();
    else await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not load the rendered page."));
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function safeRasterScale(width: number, height: number, requestedDpi: number) {
  const target = Math.max(72, Math.min(600, requestedDpi)) / 96;
  const bySide = 6000 / Math.max(width, height);
  const byArea = Math.sqrt(36_000_000 / Math.max(1, width * height));
  return Math.min(target, bySide, byArea);
}

export async function rasterizePage(page: RenderedPage, requestedDpi: number, background?: string) {
  const scale = safeRasterScale(page.width, page.height, requestedDpi);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(page.width * scale));
  canvas.height = Math.max(1, Math.round(page.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not create a print canvas.");
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  const image = await loadSvgImage(page.svg);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, scale };
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser could not encode this export.")), type, quality);
  });
}

function extendIntoBleed(page: Page, elements: Record<Id, Element>, width: number, height: number, bleed: number) {
  const next: Record<Id, Element> = { ...elements };
  const near = (a: number, b: number) => Math.abs(a - b) < 1;
  for (const id of page.elementIds) {
    const el = elements[id];
    if (!el || el.rotation || el.type === "text" || el.type === "line") continue;
    const bounds = aabb(el);
    const left = near(bounds.x, 0) || bounds.x < 0;
    const top = near(bounds.y, 0) || bounds.y < 0;
    const right = near(bounds.x + bounds.w, width) || bounds.x + bounds.w > width;
    const bottom = near(bounds.y + bounds.h, height) || bounds.y + bounds.h > height;
    if (!(left || top || right || bottom)) continue;
    const x = left ? Math.min(el.x, -bleed) : el.x;
    const y = top ? Math.min(el.y, -bleed) : el.y;
    const w = (right ? Math.max(el.x + el.w, width + bleed) : el.x + el.w) - x;
    const h = (bottom ? Math.max(el.y + el.h, height + bleed) : el.y + el.h) - y;
    const grown = { ...el, x, y, w, h } as Element;
    if (el.type === "image" && grown.type === "image") grown.crop = extendImageCrop(el, grown);
    next[id] = grown;
  }
  return next;
}

function extendImageCrop(original: ImageElement, grown: ImageElement) {
  const imageWidth = original.w / original.crop.w;
  const imageHeight = original.h / original.crop.h;
  let cropWidth = grown.w / imageWidth;
  let cropHeight = grown.h / imageHeight;
  let cropX = original.crop.x - (original.x - grown.x) / imageWidth;
  let cropY = original.crop.y - (original.y - grown.y) / imageHeight;
  const over = Math.max(cropWidth, cropHeight, 1);
  if (over > 1) {
    cropWidth /= over;
    cropHeight /= over;
  }
  cropX = Math.max(0, Math.min(1 - cropWidth, cropX));
  cropY = Math.max(0, Math.min(1 - cropHeight, cropY));
  return { x: cropX, y: cropY, w: cropWidth, h: cropHeight };
}
