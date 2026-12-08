// Renders Print Queue jobs to print-resolution page rasters so combined
// print/PDF/ZIP output is consistent no matter which tool created the job.

import {
  canvasToJpegBytes,
  createImageLoader,
  renderSheetJpeg,
  buildSheetPages,
  type ImageLoader,
} from "../quickprint/photoSheetRender";
import type { JobObject, QueueJob, QuickPrintJobSource } from "../../lib/queue";

export interface QueuePageRaster {
  jpeg: Uint8Array;
  widthMm: number;
  heightMm: number;
}

const MM_TO_PX_300DPI = 300 / 25.4;
const MAX_CANVAS_PX = 24_000_000;
const MAX_CANVAS_EDGE = 6500;

const PAPER_DIMS: Record<string, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  F4: { w: 215, h: 330 },
  Letter: { w: 215.9, h: 279.4 },
  Legal: { w: 215.9, h: 355.6 },
};

function quickPrintPageSize(config: QuickPrintJobSource["config"]) {
  const paper = PAPER_DIMS[config.paper] ?? PAPER_DIMS.A4;
  // Quick Print prints landscape compositions rotated onto a portrait sheet.
  return { widthMm: paper.w, heightMm: paper.h, compWidthMm: config.orientation === "landscape" ? paper.h : paper.w, compHeightMm: config.orientation === "landscape" ? paper.w : paper.h };
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rx: number, ry: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, [{ x: rx, y: ry }]);
    return;
  }
  // Fallback for older engines.
  const r = Math.min(rx, ry, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawObject(ctx: CanvasRenderingContext2D, item: JobObject, scale: number, image: HTMLImageElement | null) {
  const w = item.width * scale;
  const h = item.height * scale;
  ctx.save();
  ctx.translate((item.x + item.width / 2) * scale, (item.y + item.height / 2) * scale);
  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);

  // Clip to the object shape, matching the editor preview.
  if (item.shape === "circle") {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.clip();
  } else if (item.shape === "rounded") {
    roundedRectPath(ctx, -w / 2, -h / 2, w, h, item.width * 0.14 * scale, item.height * 0.14 * scale);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.clip();
  }

  if (image && item.src && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const bw = item.width;
    const bh = item.height;
    const fitScale = item.fit === "cover"
      ? Math.max(bw / image.naturalWidth, bh / image.naturalHeight)
      : Math.min(bw / image.naturalWidth, bh / image.naturalHeight);
    const rw = image.naturalWidth * fitScale;
    const rh = image.naturalHeight * fitScale;
    const k = item.cropScale > 0 ? item.cropScale : 1;
    // CSS object-position offsets, then transform: scale(k) around the box center.
    const rx = (bw - rw) * (item.cropX / 100);
    const ry = (bh - rh) * (item.cropY / 100);
    const fx = (rx - bw / 2) * k + bw / 2;
    const fy = (ry - bh / 2) * k + bh / 2;
    ctx.drawImage(
      image,
      (fx - bw / 2) * scale,
      (fy - bh / 2) * scale,
      rw * k * scale,
      rh * k * scale,
    );
  }
  // Unfilled frames print as nothing (transparent), matching Quick Print output.

  ctx.restore();
}

/** Render one Quick Print job page to a canvas at print resolution. */
export async function renderQuickPrintCanvas(
  objects: JobObject[],
  config: QuickPrintJobSource["config"],
  loader: ImageLoader,
): Promise<HTMLCanvasElement> {
  const { widthMm, heightMm, compWidthMm, compHeightMm } = quickPrintPageSize(config);
  let scale = MM_TO_PX_300DPI;
  const edge = Math.max(widthMm, heightMm) * scale;
  const area = widthMm * scale * heightMm * scale;
  if (edge > MAX_CANVAS_EDGE) scale *= MAX_CANVAS_EDGE / edge;
  if (widthMm * scale * heightMm * scale > MAX_CANVAS_PX) scale *= Math.sqrt(MAX_CANVAS_PX / area);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(widthMm * scale));
  canvas.height = Math.max(1, Math.round(heightMm * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");

  ctx.fillStyle = /^#[\da-f]{6}$/i.test(config.background) ? config.background : "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const landscape = config.orientation === "landscape";
  ctx.save();
  if (landscape) {
    // Rotate the landscape composition onto the portrait physical sheet.
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.translate((-compWidthMm * scale) / 2, (-compHeightMm * scale) / 2);
  }

  const ordered = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  for (const item of ordered) {
    let image: HTMLImageElement | null = null;
    if (item.src) {
      try {
        image = await loader(item.src);
      } catch {
        image = null;
      }
    }
    drawObject(ctx, item, scale, image);
  }
  ctx.restore();
  return canvas;
}

async function renderJobToPages(job: QueueJob, loader: ImageLoader): Promise<QueuePageRaster[]> {
  if (job.source.kind === "photo-sheet") {
    const urls = job.source.photos.map((photo) => URL.createObjectURL(photo.blob));
    try {
      const pages = buildSheetPages(
        job.source.photos.map((photo, index) => ({
          src: urls[index],
          name: photo.name,
          width: photo.width,
          height: photo.height,
          pdfPage: photo.pdfPage,
        })),
        job.source.config,
      );
      const out: QueuePageRaster[] = [];
      for (const page of pages) {
        out.push({
          jpeg: await renderSheetJpeg(page, {
            borderMm: job.source.config.borderMm,
            fit: job.source.config.fit,
            cutLines: job.source.config.cutLines,
          }, loader),
          widthMm: page.widthMm,
          heightMm: page.heightMm,
        });
      }
      return out;
    } finally {
      urls.forEach((url) => URL.revokeObjectURL(url));
    }
  }

  const canvas = await renderQuickPrintCanvas(job.source.objects, job.source.config, loader);
  try {
    const { widthMm, heightMm } = quickPrintPageSize(job.source.config);
    return [{ jpeg: await canvasToJpegBytes(canvas), widthMm, heightMm }];
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Render every page of a job (each copy shares the same pages). */
export async function renderQueueJobPages(
  job: QueueJob,
  onProgress?: (done: number, total: number) => void,
): Promise<QueuePageRaster[]> {
  const loader = createImageLoader();
  try {
    onProgress?.(1, 1);
    return await renderJobToPages(job, loader);
  } finally {
    loader.clear();
  }
}

/** Render all jobs in order, repeating pages per copy. */
export async function renderQueuePages(
  jobs: QueueJob[],
  onProgress?: (done: number, total: number) => void,
): Promise<QueuePageRaster[]> {
  const loader = createImageLoader();
  try {
    const total = Math.max(1, jobs.length);
    const out: QueuePageRaster[] = [];
    for (const [index, job] of jobs.entries()) {
      onProgress?.(index + 1, total);
      const pages = await renderJobToPages(job, loader);
      for (let copy = 0; copy < Math.max(1, job.copies); copy += 1) out.push(...pages);
    }
    return out;
  } finally {
    loader.clear();
  }
}
