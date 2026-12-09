export type PrintPaper = "design" | "A3" | "A4" | "A5" | "Letter" | "Legal";
export type PrintOrientation = "auto" | "portrait" | "landscape";
export type PrintScaling = "fit" | "actual";

export interface PrintLayoutOptions {
  paper: PrintPaper;
  orientation: PrintOrientation;
  scaling: PrintScaling;
  marginsMm: number;
  autoRotate: boolean;
}

export interface PrintLayout {
  pageWidthMm: number;
  pageHeightMm: number;
  imageLeftMm: number;
  imageTopMm: number;
  imageWidthMm: number;
  imageHeightMm: number;
  sourceWidthMm: number;
  sourceHeightMm: number;
  designWidthMm: number;
  designHeightMm: number;
  marginMm: number;
  scale: number;
  rotated: boolean;
}

export const PRINT_PAPER_SIZES: Record<Exclude<PrintPaper, "design">, { width: number; height: number }> = {
  A3: { width: 297, height: 420 },
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
};

const PX_TO_MM = 25.4 / 96;
const roundMm = (value: number) => Number(value.toFixed(4));

export function resolvePrintLayout(
  designWidthPx: number,
  designHeightPx: number,
  options: PrintLayoutOptions,
): PrintLayout {
  if (!Number.isFinite(designWidthPx) || !Number.isFinite(designHeightPx) || designWidthPx <= 0 || designHeightPx <= 0) {
    throw new Error("The design has invalid page dimensions.");
  }

  const designWidthMm = designWidthPx * PX_TO_MM;
  const designHeightMm = designHeightPx * PX_TO_MM;
  const base = options.paper === "design"
    ? { width: designWidthMm, height: designHeightMm }
    : PRINT_PAPER_SIZES[options.paper];
  let pageWidthMm = base.width;
  let pageHeightMm = base.height;
  const landscape = options.orientation === "auto"
    ? designWidthMm > designHeightMm
    : options.orientation === "landscape";
  if (landscape !== (pageWidthMm > pageHeightMm)) {
    [pageWidthMm, pageHeightMm] = [pageHeightMm, pageWidthMm];
  }

  const maxMargin = Math.max(0, Math.min(pageWidthMm, pageHeightMm) / 2 - 0.5);
  const marginMm = Math.min(maxMargin, Math.max(0, Number.isFinite(options.marginsMm) ? options.marginsMm : 5));
  const availableWidth = Math.max(1, pageWidthMm - marginMm * 2);
  const availableHeight = Math.max(1, pageHeightMm - marginMm * 2);

  let rotated = false;
  if (options.autoRotate) {
    const normalScale = Math.min(availableWidth / designWidthMm, availableHeight / designHeightMm);
    const rotatedScale = Math.min(availableWidth / designHeightMm, availableHeight / designWidthMm);
    if (options.scaling === "fit") {
      rotated = rotatedScale > normalScale + 1e-6;
    } else {
      const visibleRatio = (width: number, height: number) =>
        (Math.min(width, availableWidth) * Math.min(height, availableHeight)) / (width * height);
      rotated = visibleRatio(designHeightMm, designWidthMm) > visibleRatio(designWidthMm, designHeightMm) + 1e-6;
    }
  }

  const contentWidthMm = rotated ? designHeightMm : designWidthMm;
  const contentHeightMm = rotated ? designWidthMm : designHeightMm;
  const scale = options.scaling === "fit"
    ? Math.min(availableWidth / contentWidthMm, availableHeight / contentHeightMm)
    : 1;
  const imageWidthMm = contentWidthMm * scale;
  const imageHeightMm = contentHeightMm * scale;

  return {
    pageWidthMm: roundMm(pageWidthMm),
    pageHeightMm: roundMm(pageHeightMm),
    imageLeftMm: roundMm((pageWidthMm - imageWidthMm) / 2),
    imageTopMm: roundMm((pageHeightMm - imageHeightMm) / 2),
    imageWidthMm: roundMm(imageWidthMm),
    imageHeightMm: roundMm(imageHeightMm),
    sourceWidthMm: roundMm(designWidthMm * scale),
    sourceHeightMm: roundMm(designHeightMm * scale),
    designWidthMm: roundMm(designWidthMm),
    designHeightMm: roundMm(designHeightMm),
    marginMm: roundMm(marginMm),
    scale: Number(scale.toFixed(6)),
    rotated,
  };
}
