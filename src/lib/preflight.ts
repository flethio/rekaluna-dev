// Print preflight: explains likely print problems in plain language with a
// fix suggestion. Only flags measurable problems — never guesses about the
// printer itself. Pure functions so they can be unit-tested.

import type { MessageKey } from "./i18n";

export interface PreflightIssue {
  id: string;
  level: "info" | "warning";
  messageKey: MessageKey;
  params?: Record<string, string | number>;
}

export interface PreflightObjectLike {
  kind: "image" | "frame";
  src: string | null;
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  cropScale: number;
  fit?: "cover" | "contain";
}

export interface PreflightPhotoLike {
  name: string;
  width: number;
  height: number;
  pdfPage?: number;
}

/** PPI a source image ends up at when drawn to fit/cover a box (mm), with crop zoom. */
export function effectivePpi(
  naturalWidth: number,
  naturalHeight: number,
  boxWidthMm: number,
  boxHeightMm: number,
  fit: "cover" | "contain" | "fit" | "crop",
  cropScale = 1,
): number {
  if (!naturalWidth || !naturalHeight || boxWidthMm <= 0 || boxHeightMm <= 0) return Infinity;
  const coverLike = fit === "cover" || fit === "crop";
  const scale = coverLike
    ? Math.max(boxWidthMm / naturalWidth, boxHeightMm / naturalHeight)
    : Math.min(boxWidthMm / naturalWidth, boxHeightMm / naturalHeight);
  const drawnWidthMm = naturalWidth * scale * (cropScale > 0 ? cropScale : 1);
  return (naturalWidth / drawnWidthMm) * 25.4;
}

const SOFT_PPI = 150;

export function quickPrintPreflight(
  objects: PreflightObjectLike[],
  page: { compWidthMm: number; compHeightMm: number },
): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  if (objects.length === 0) {
    issues.push({ id: "qp-empty", level: "info", messageKey: "preflightEmpty" });
    return issues;
  }

  const emptyFrames = objects.filter((item) => item.kind === "frame" && !item.src).length;
  if (emptyFrames > 0) {
    issues.push({ id: "qp-frames", level: "info", messageKey: "preflightEmptyFrames", params: { count: emptyFrames } });
  }

  const offPage = objects.filter(
    (item) =>
      item.x + item.width <= 0
      || item.y + item.height <= 0
      || item.x >= page.compWidthMm
      || item.y >= page.compHeightMm,
  ).length;
  if (offPage > 0) {
    issues.push({ id: "qp-offpage", level: "warning", messageKey: "preflightOffPage", params: { count: offPage } });
  }

  const soft: string[] = [];
  for (const item of objects) {
    if (item.kind !== "image" || !item.src || !item.naturalWidth) continue;
    const ppi = effectivePpi(
      item.naturalWidth,
      item.naturalHeight,
      item.width,
      item.height,
      item.fit === "contain" ? "contain" : "cover",
      item.cropScale,
    );
    if (ppi < SOFT_PPI) soft.push(`${item.name} (${Math.round(ppi)} PPI)`);
    if (soft.length >= 3) break;
  }
  if (soft.length > 0) {
    issues.push({ id: "qp-lowres", level: "warning", messageKey: "preflightLowRes", params: { names: soft.join(", ") } });
  }

  return issues;
}

export function photoSheetPreflight(
  photos: PreflightPhotoLike[],
  config: {
    perPage: number;
    gap: number;
    borderMm: number;
    fit: "fit" | "crop";
    autoRotate: boolean;
    originalPdfSize: boolean;
  },
  cell: { widthMm: number; heightMm: number },
): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  if (photos.length === 0) {
    issues.push({ id: "ps-empty", level: "info", messageKey: "preflightEmpty" });
    return issues;
  }

  const pdfPages = photos.filter((photo) => photo.pdfPage !== undefined);
  if (pdfPages.length > 0) {
    issues.push({ id: "ps-pdf", level: "info", messageKey: "preflightPdfPages", params: { count: pdfPages.length } });
    issues.push({
      id: "ps-pdf-size",
      level: "info",
      messageKey: config.originalPdfSize ? "preflightPdfOriginal" : "preflightPdfScaled",
    });
  }

  const innerWidth = Math.max(1, cell.widthMm - 2 * config.borderMm);
  const innerHeight = Math.max(1, cell.heightMm - 2 * config.borderMm);

  if (config.fit === "crop") {
    // Photos whose aspect differs a lot from the slot get cropped noticeably.
    const cropped = photos.filter((photo) => {
      if (photo.pdfPage !== undefined || !photo.width || !photo.height) return false;
      const rotated = config.autoRotate && photo.width < photo.height !== innerWidth < innerHeight;
      const boxW = rotated ? innerHeight : innerWidth;
      const boxH = rotated ? innerWidth : innerHeight;
      return Math.abs(photo.width / photo.height - boxW / boxH) > 0.05;
    });
    if (cropped.length > 0) {
      issues.push({ id: "ps-crop", level: "info", messageKey: "preflightCrop", params: { count: cropped.length } });
    }
  }

  const soft: string[] = [];
  for (const photo of photos) {
    if (photo.pdfPage !== undefined || !photo.width || !photo.height) continue;
    // With auto-rotate the photo fills the cell on its best side.
    const rotated = config.autoRotate && photo.width < photo.height !== innerWidth < innerHeight;
    const boxW = rotated ? innerHeight : innerWidth;
    const boxH = rotated ? innerWidth : innerHeight;
    const ppi = effectivePpi(photo.width, photo.height, boxW, boxH, "contain");
    if (ppi < SOFT_PPI) soft.push(`${photo.name} (${Math.round(ppi)} PPI)`);
    if (soft.length >= 3) break;
  }
  if (soft.length > 0) {
    issues.push({ id: "ps-lowres", level: "warning", messageKey: "preflightLowRes", params: { names: soft.join(", ") } });
  }

  return issues;
}
