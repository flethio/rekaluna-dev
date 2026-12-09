// OpenTempl stores design geometry in CSS pixels at 96 px/in. Keeping that
// convention makes its canvas transforms reusable while still yielding exact
// physical output after conversion to mm or PDF points.
export const CSS_PX_PER_INCH = 96;
export const POINTS_PER_INCH = 72;
export const MM_PER_INCH = 25.4;

export const mmToPx = (mm: number) => (mm * CSS_PX_PER_INCH) / MM_PER_INCH;
export const pxToMm = (px: number) => (px * MM_PER_INCH) / CSS_PX_PER_INCH;
export const pxToPt = (px: number) => (px * POINTS_PER_INCH) / CSS_PX_PER_INCH;
export const ptToPx = (pt: number) => (pt * CSS_PX_PER_INCH) / POINTS_PER_INCH;
export const roundTo = (value: number, places = 2) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};
