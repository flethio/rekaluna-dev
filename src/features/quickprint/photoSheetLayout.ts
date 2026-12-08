// Photo Sheet layout engine.
// Pure geometry in physical millimeters — the single source of truth for the
// live preview, the print output, PDF, JPG, and ZIP exports.

export interface PaperSize {
  id: string;
  group: "iso" | "us" | "photo";
  width: number; // mm, portrait base
  height: number; // mm, portrait base
  inches?: string; // conventional inch label for photo papers
}

// Physical paper dimensions in millimeters. Photo sizes follow the common
// photo-lab R series (4R = 4 x 6 in, 8R = 8 x 10 in, ...).
export const PAPER_SIZES: PaperSize[] = [
  { id: "A3", group: "iso", width: 297, height: 420 },
  { id: "A4", group: "iso", width: 210, height: 297 },
  { id: "A5", group: "iso", width: 148, height: 210 },
  { id: "Letter", group: "us", width: 215.9, height: 279.4 },
  { id: "Legal", group: "us", width: 215.9, height: 355.6 },
  { id: "2R", group: "photo", width: 64, height: 89, inches: "2.5 × 3.5 in" },
  { id: "3R", group: "photo", width: 89, height: 127, inches: "3.5 × 5 in" },
  { id: "4R", group: "photo", width: 102, height: 152, inches: "4 × 6 in" },
  { id: "5R", group: "photo", width: 127, height: 178, inches: "5 × 7 in" },
  { id: "6R", group: "photo", width: 152, height: 203, inches: "6 × 8 in" },
  { id: "8R", group: "photo", width: 203, height: 254, inches: "8 × 10 in" },
  { id: "10R", group: "photo", width: 254, height: 305, inches: "10 × 12 in" },
  { id: "11R", group: "photo", width: 279, height: 356, inches: "11 × 14 in" },
  { id: "12R", group: "photo", width: 305, height: 381, inches: "12 × 15 in" },
];

// Older builds stored photo paper as "4x6" style keys. Map them to the R series.
const LEGACY_PAPER: Record<string, string> = {
  "4x6": "4R",
  "5x7": "5R",
  "6x8": "6R",
  "8x10": "8R",
};

export function paperSize(id: string): PaperSize {
  const key = LEGACY_PAPER[id] ?? id;
  return PAPER_SIZES.find((paper) => paper.id === key) ?? PAPER_SIZES[1]; // A4
}

export interface MmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetSize {
  widthMm: number;
  heightMm: number;
}

export function sheetSize(paperId: string, orientation: "portrait" | "landscape"): SheetSize {
  const paper = paperSize(paperId);
  return orientation === "portrait"
    ? { widthMm: paper.width, heightMm: paper.height }
    : { widthMm: paper.height, heightMm: paper.width };
}

/** Safe margin around the sheet content: 5 mm on regular paper, less on small photo paper. */
export function sheetMargin(widthMm: number, heightMm: number): number {
  return Math.min(5, Math.max(2, Math.min(widthMm, heightMm) * 0.05));
}

export function clampGap(gap: number): number {
  if (!Number.isFinite(gap)) return 0;
  return Math.max(0, Math.min(20, gap));
}

export function clampPerPage(count: number): number {
  if (!Number.isFinite(count)) return 4;
  return Math.max(1, Math.min(30, Math.round(count)));
}

/**
 * Pick a grid for `count` photos that fills the sheet with near-square cells.
 * Perfect rectangles win (2x2, 2x3, 3x4, ...); prime counts fall back to the
 * closest grid with at most a couple of empty slots.
 */
export function gridFor(count: number, widthMm: number, heightMm: number): { cols: number; rows: number } {
  const n = clampPerPage(count);
  let best = { cols: n, rows: 1, score: Number.POSITIVE_INFINITY };
  for (let cols = 1; cols <= n; cols += 1) {
    const rows = Math.ceil(n / cols);
    const slots = cols * rows;
    const cellRatio = widthMm / cols / (heightMm / rows);
    const score = Math.abs(Math.log(cellRatio)) + 0.3 * ((slots - n) / n);
    if (score < best.score) best = { cols, rows, score };
  }
  return { cols: best.cols, rows: best.rows };
}

export interface SlotLayout {
  cols: number;
  rows: number;
  gapMm: number;
  marginMm: number;
  cellWidth: number;
  cellHeight: number;
  slots: MmRect[];
}

/** Row-major cell rectangles in millimeters, including gap and margin. */
export function computeSlots(
  size: SheetSize,
  cols: number,
  rows: number,
  gapMm: number,
): SlotLayout {
  const marginMm = sheetMargin(size.widthMm, size.heightMm);
  const innerW = size.widthMm - marginMm * 2;
  const innerH = size.heightMm - marginMm * 2;
  // Never let a large gap push the cells to zero or negative size.
  const maxGapX = cols > 1 ? (innerW / (cols - 1)) * 0.9 : Number.POSITIVE_INFINITY;
  const maxGapY = rows > 1 ? (innerH / (rows - 1)) * 0.9 : Number.POSITIVE_INFINITY;
  const gap = Math.min(clampGap(gapMm), maxGapX, maxGapY);
  const cellWidth = (innerW - gap * (cols - 1)) / cols;
  const cellHeight = (innerH - gap * (rows - 1)) / rows;
  const slots: MmRect[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      slots.push({
        x: marginMm + col * (cellWidth + gap),
        y: marginMm + row * (cellHeight + gap),
        w: cellWidth,
        h: cellHeight,
      });
    }
  }
  return { cols, rows, gapMm: gap, marginMm, cellWidth, cellHeight, slots };
}

/** Keep a photo border inside its cell even for tiny slots. */
export function clampBorder(borderMm: number, rect: MmRect): number {
  return Math.max(0, Math.min(borderMm, Math.min(rect.w, rect.h) / 2 - 0.1));
}

/** Rotate a photo 90 degrees when it fills the slot better that way. */
export function shouldRotate(
  image: { width: number; height: number },
  cellWidth: number,
  cellHeight: number,
  enabled: boolean,
): boolean {
  if (!enabled || !image.width || !image.height) return false;
  const imageRatio = image.width / image.height;
  const slotRatio = cellWidth / cellHeight;
  const normalDifference = Math.abs(Math.log(slotRatio / imageRatio));
  const rotatedDifference = Math.abs(Math.log(slotRatio / (1 / imageRatio)));
  return rotatedDifference + 0.02 < normalDifference;
}

export type FitMode = "fit" | "crop";

export interface DrawPlan {
  /** World-space center of the photo area (mm). */
  cx: number;
  cy: number;
  /** Drawn size in local (pre-rotation) millimeters, centered on (cx, cy). */
  dw: number;
  dh: number;
  /** Source rect in image pixels. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  rotate: boolean;
}

/**
 * Compute how a photo maps into a photo area. The result is expressed in a
 * local frame centered on the area: rotate the canvas by 90 degrees around
 * (cx, cy) first when `rotate` is set, then draw the source rect centered at
 * the origin with size (dw, dh). Shared by the canvas exporter so that
 * JPG/PDF/ZIP output matches the CSS preview exactly.
 */
export function fitPhoto(
  image: { width: number; height: number },
  area: MmRect,
  fit: FitMode,
  rotate: boolean,
): DrawPlan {
  const localW = rotate ? area.h : area.w;
  const localH = rotate ? area.w : area.h;
  const scale = fit === "crop"
    ? Math.max(localW / image.width, localH / image.height)
    : Math.min(localW / image.width, localH / image.height);
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;

  if (fit === "crop") {
    // Fill the whole area; the overflow is trimmed from the source image.
    const sw = localW / scale;
    const sh = localH / scale;
    return {
      cx,
      cy,
      dw: localW,
      dh: localH,
      sx: (image.width - sw) / 2,
      sy: (image.height - sh) / 2,
      sw,
      sh,
      rotate,
    };
  }

  // Fit: keep the whole photo, letterboxed inside the area.
  return {
    cx,
    cy,
    dw: image.width * scale,
    dh: image.height * scale,
    sx: 0,
    sy: 0,
    sw: image.width,
    sh: image.height,
    rotate,
  };
}
