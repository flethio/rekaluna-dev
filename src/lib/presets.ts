// Smart print presets: built-in page setups for common print-shop jobs plus
// user-saved presets. Presets store settings only — never images or documents.
// Some built-ins declare capability needs (borderless, duplex) that only the
// shop owner can confirm for their printer; Rekaluna never assumes them.

export type PresetTarget = "quick-print" | "photo-sheet";

export interface QuickPrintPresetData {
  target: "quick-print";
  paper: "A4" | "F4" | "Letter" | "Legal";
  orientation: "portrait" | "landscape";
  margin: number;
  background: string;
}

export interface PhotoSheetPresetData {
  target: "photo-sheet";
  paper: string;
  orientation: "portrait" | "landscape";
  perPage: number;
  gap: number;
  borderMm: number;
  fit: "fit" | "crop";
  cutLines: boolean;
  autoRotate: boolean;
}

export type PresetCapability = "borderless" | "duplex";

interface PresetBase {
  id: string;
  name: string;
  builtin?: boolean;
  /** Declared capability requirement — apply only when the printer supports it. */
  needs?: PresetCapability;
}

export type Preset = (PresetBase & QuickPrintPresetData) | (PresetBase & PhotoSheetPresetData);

export const BUILTIN_PRESETS: Preset[] = [
  // Quick Print page setups
  { id: "qp-a4-doc", name: "A4 document", target: "quick-print", paper: "A4", orientation: "portrait", margin: 10, background: "#FFFFFF", builtin: true },
  { id: "qp-a4-land", name: "A4 landscape", target: "quick-print", paper: "A4", orientation: "landscape", margin: 10, background: "#FFFFFF", builtin: true },
  { id: "qp-letter-doc", name: "Letter document", target: "quick-print", paper: "Letter", orientation: "portrait", margin: 10, background: "#FFFFFF", builtin: true },
  { id: "qp-f4-doc", name: "F4 document", target: "quick-print", paper: "F4", orientation: "portrait", margin: 10, background: "#FFFFFF", builtin: true },
  { id: "qp-a4-borderless", name: "A4 borderless photo", target: "quick-print", paper: "A4", orientation: "portrait", margin: 0, background: "#FFFFFF", builtin: true, needs: "borderless" },
  // Photo Sheet setups
  { id: "ps-a4-4up", name: "Photo sheet A4 · 4 photos", target: "photo-sheet", paper: "A4", orientation: "portrait", perPage: 4, gap: 2, borderMm: 2, fit: "fit", cutLines: true, autoRotate: true, builtin: true },
  { id: "ps-a4-2up", name: "Photo sheet A4 · 2 photos", target: "photo-sheet", paper: "A4", orientation: "portrait", perPage: 2, gap: 2, borderMm: 2, fit: "crop", cutLines: true, autoRotate: true, builtin: true },
  { id: "ps-2r", name: "Photo 2R · crop", target: "photo-sheet", paper: "2R", orientation: "portrait", perPage: 1, gap: 0, borderMm: 0, fit: "crop", cutLines: false, autoRotate: true, builtin: true },
  { id: "ps-4r", name: "Photo 4R · crop", target: "photo-sheet", paper: "4R", orientation: "portrait", perPage: 1, gap: 0, borderMm: 0, fit: "crop", cutLines: false, autoRotate: true, builtin: true },
  { id: "ps-5r", name: "Photo 5R · crop", target: "photo-sheet", paper: "5R", orientation: "portrait", perPage: 1, gap: 0, borderMm: 0, fit: "crop", cutLines: false, autoRotate: true, builtin: true },
  { id: "ps-a4-borderless", name: "Photo sheet A4 · borderless", target: "photo-sheet", paper: "A4", orientation: "portrait", perPage: 4, gap: 0, borderMm: 0, fit: "crop", cutLines: false, autoRotate: true, builtin: true, needs: "borderless" },
];

export function presetsFor(target: PresetTarget, userPresets: Preset[]): Preset[] {
  return [...BUILTIN_PRESETS, ...userPresets].filter((preset) => preset.target === target);
}

export function makePresetId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);
}
