import { mmToPx } from "../print/units";

// Print-size presets adapted from OpenTempl's `doc/formats.ts`; this editor
// deliberately keeps only paper and photo sizes relevant to Rekaluna.
export interface PrintFormat {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  category: "paper" | "photo";
}

export const PRINT_FORMATS: PrintFormat[] = [
  { id: "a3", label: "A3", widthMm: 297, heightMm: 420, category: "paper" },
  { id: "a4", label: "A4", widthMm: 210, heightMm: 297, category: "paper" },
  { id: "a5", label: "A5", widthMm: 148, heightMm: 210, category: "paper" },
  { id: "letter", label: "US Letter", widthMm: 215.9, heightMm: 279.4, category: "paper" },
  { id: "legal", label: "US Legal", widthMm: 215.9, heightMm: 355.6, category: "paper" },
  { id: "photo-4x6", label: "4 × 6 in photo", widthMm: 101.6, heightMm: 152.4, category: "photo" },
  { id: "photo-5x7", label: "5 × 7 in photo", widthMm: 127, heightMm: 177.8, category: "photo" },
  { id: "photo-6x8", label: "6 × 8 in photo", widthMm: 152.4, heightMm: 203.2, category: "photo" },
  { id: "photo-8x10", label: "8 × 10 in photo", widthMm: 203.2, heightMm: 254, category: "photo" },
];

export function formatById(id?: string) {
  return PRINT_FORMATS.find((format) => format.id === id);
}

export function formatPixels(format: PrintFormat, orientation: "portrait" | "landscape") {
  const w = mmToPx(format.widthMm);
  const h = mmToPx(format.heightMm);
  return orientation === "portrait" ? { width: w, height: h } : { width: h, height: w };
}

export function orientationFor(widthPx: number, heightPx: number): "portrait" | "landscape" {
  return widthPx <= heightPx ? "portrait" : "landscape";
}
