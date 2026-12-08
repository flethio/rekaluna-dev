// Canvas rendering for Photo Sheet exports (JPG / ZIP / PDF) plus download and
// share helpers. Uses the same millimeter layout as the live preview so every
// export is pixel-consistent with what the operator sees on screen.

import { clampBorder, fitPhoto, gridFor, computeSlots, sheetSize, shouldRotate, type FitMode, type MmRect, type SheetSize } from "./photoSheetLayout";
import { paginate } from "./sheetSequence";

export interface RenderPhoto {
  src: string;
  name: string;
  width: number;
  height: number;
}

export interface RenderCell {
  rect: MmRect;
  photo?: RenderPhoto;
  rotate: boolean;
}

export interface PhotoSheetPage {
  kind: "photos" | "pdf";
  widthMm: number;
  heightMm: number;
  cells: RenderCell[];
  /** Present on PDF sheets: the full-page raster to place. */
  pdf?: RenderPhoto;
  /** Safe margin around the PDF raster (0 when placed at original size). */
  pdfMarginMm?: number;
}

export interface RenderOptions {
  borderMm: number;
  fit: FitMode;
  cutLines: boolean;
  /** Target resolution; scaled down automatically for very large sheets. */
  dpi?: number;
}

export interface SheetPhotoInput {
  src: string;
  name: string;
  /** Pixels for photos; PDF points when pdfPage is set. */
  width: number;
  height: number;
  pdfPage?: number;
}

export interface SheetConfig {
  paper: string;
  orientation: "portrait" | "landscape";
  perPage: number;
  gap: number;
  borderMm: number;
  fit: FitMode;
  cutLines: boolean;
  autoRotate: boolean;
  originalPdfSize: boolean;
}

const PT_TO_MM = 25.4 / 72;

/** Build the page models for a photo-sheet job. Shared by the workspace and the print queue. */
export function buildSheetPages(photos: SheetPhotoInput[], config: SheetConfig): PhotoSheetPage[] {
  const size = sheetSize(config.paper, config.orientation);
  const grid = gridFor(config.perPage, size.widthMm, size.heightMm);
  const layout = computeSlots(size, grid.cols, grid.rows, config.gap);
  const sheets = paginate(photos, config.perPage);
  return sheets.map((sheet) => {
    if ("pdf" in sheet) {
      const pdf = sheet.pdf;
      return {
        kind: "pdf" as const,
        widthMm: config.originalPdfSize ? pdf.width * PT_TO_MM : size.widthMm,
        heightMm: config.originalPdfSize ? pdf.height * PT_TO_MM : size.heightMm,
        cells: [],
        pdf: { src: pdf.src, name: pdf.name, width: pdf.width, height: pdf.height },
        pdfMarginMm: config.originalPdfSize ? 0 : 5,
      };
    }
    return {
      kind: "photos" as const,
      widthMm: size.widthMm,
      heightMm: size.heightMm,
      cells: layout.slots.map((rect, index) => {
        const photo = sheet.photos[index];
        return {
          rect,
          photo: photo
            ? { src: photo.src, name: photo.name, width: photo.width, height: photo.height }
            : undefined,
          rotate: photo
            ? shouldRotate(photo, layout.cellWidth, layout.cellHeight, config.autoRotate)
            : false,
        };
      }),
    };
  });
}

const MAX_CANVAS_PX = 24_000_000; // stay under iOS canvas limits even for A3
const MAX_CANVAS_EDGE = 6500;

export type ImageLoader = (src: string) => Promise<HTMLImageElement>;

/** Load and cache decoded images for repeated page renders. */
export function createImageLoader(): ImageLoader & { clear: () => void } {
  const cache = new Map<string, Promise<HTMLImageElement>>();
  const load = (src: string) => {
    let entry = cache.get(src);
    if (!entry) {
      entry = new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Could not decode image"));
        image.src = src;
      });
      cache.set(src, entry);
    }
    return entry;
  };
  return Object.assign(load, {
    clear() {
      cache.clear();
    },
  });
}

function canvasScale(size: SheetSize, dpi: number) {
  let scale = dpi / 25.4;
  const edge = Math.max(size.widthMm, size.heightMm) * scale;
  const area = size.widthMm * scale * size.heightMm * scale;
  if (edge > MAX_CANVAS_EDGE) scale *= MAX_CANVAS_EDGE / edge;
  if (size.widthMm * scale * size.heightMm * scale > MAX_CANVAS_PX) {
    scale *= Math.sqrt(MAX_CANVAS_PX / area);
  }
  return scale;
}

/** Render one sheet to a canvas at print resolution. */
export async function renderSheetCanvas(
  page: PhotoSheetPage,
  options: RenderOptions,
  loader: ImageLoader,
): Promise<HTMLCanvasElement> {
  const scale = canvasScale({ widthMm: page.widthMm, heightMm: page.heightMm }, options.dpi ?? 300);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(page.widthMm * scale));
  canvas.height = Math.max(1, Math.round(page.heightMm * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const cell of page.cells) {
    const photo = cell.photo;
    if (!photo) continue;
    const border = clampBorder(options.borderMm, cell.rect);
    const area: MmRect = {
      x: cell.rect.x + border,
      y: cell.rect.y + border,
      w: cell.rect.w - border * 2,
      h: cell.rect.h - border * 2,
    };
    if (area.w <= 0 || area.h <= 0) continue;

    const image = await loader(photo.src);
    const plan = fitPhoto(
      { width: photo.width || image.naturalWidth, height: photo.height || image.naturalHeight },
      area,
      options.fit,
      cell.rotate,
    );

    ctx.save();
    ctx.translate(plan.cx * scale, plan.cy * scale);
    if (plan.rotate) ctx.rotate(Math.PI / 2);
    ctx.drawImage(
      image,
      plan.sx,
      plan.sy,
      plan.sw,
      plan.sh,
      (-plan.dw / 2) * scale,
      (-plan.dh / 2) * scale,
      plan.dw * scale,
      plan.dh * scale,
    );
    ctx.restore();
  }

  if (page.kind === "pdf" && page.pdf) {
    const image = await loader(page.pdf.src);
    const margin = Math.max(0, page.pdfMarginMm ?? 0);
    const area: MmRect = {
      x: margin,
      y: margin,
      w: page.widthMm - margin * 2,
      h: page.heightMm - margin * 2,
    };
    const plan = fitPhoto(
      { width: page.pdf.width || image.naturalWidth, height: page.pdf.height || image.naturalHeight },
      area,
      "fit",
      false,
    );
    ctx.drawImage(
      image,
      plan.sx,
      plan.sy,
      plan.sw,
      plan.sh,
      (plan.cx - plan.dw / 2) * scale,
      (plan.cy - plan.dh / 2) * scale,
      plan.dw * scale,
      plan.dh * scale,
    );
  }

  if (options.cutLines) {
    ctx.strokeStyle = "#777777";
    ctx.lineWidth = Math.max(1, 0.18 * scale);
    for (const cell of page.cells) {
      ctx.strokeRect(
        cell.rect.x * scale,
        cell.rect.y * scale,
        cell.rect.w * scale,
        cell.rect.h * scale,
      );
    }
  }

  return canvas;
}

export function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("JPEG encode failed"));
          return;
        }
        blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject);
      },
      "image/jpeg",
      quality,
    );
  });
}

export async function renderSheetJpeg(
  page: PhotoSheetPage,
  options: RenderOptions,
  loader: ImageLoader,
): Promise<Uint8Array> {
  const canvas = await renderSheetCanvas(page, options, loader);
  try {
    return await canvasToJpegBytes(canvas);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function downloadBytes(bytes: Uint8Array, filename: string, type: string) {
  const blob = new Blob([bytes as unknown as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Share a PDF via the Web Share API; falls back to a download. Returns "shared" | "downloaded". */
export async function sharePdf(bytes: Uint8Array, filename: string): Promise<"shared" | "downloaded"> {
  const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
  const file = new File([blob], filename, { type: "application/pdf" });
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
    share?: (data: ShareData) => Promise<void>;
  };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      // fall through to download when sharing fails
    }
  }
  downloadBytes(bytes, filename, "application/pdf");
  return "downloaded";
}
