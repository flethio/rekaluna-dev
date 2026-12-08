// Pure job math for the Print Queue — no React, unit-testable under node:test.

export interface JobPhotoLike {
  width: number;
  height: number;
  pdfPage?: number;
}

export interface JobObjectLike {
  kind: "image" | "frame";
  src: string | null;
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shape: "square" | "rounded" | "circle";
  fit: "cover" | "contain";
  cropScale: number;
  cropX: number;
  cropY: number;
  zIndex: number;
}

export type JobSourceLike =
  | {
    kind: "photo-sheet";
    config: {
      paper: string;
      orientation: "portrait" | "landscape";
      perPage: number;
      gap: number;
      borderMm: number;
      fit: "fit" | "crop";
      cutLines: boolean;
      autoRotate: boolean;
      originalPdfSize: boolean;
    };
    photos: JobPhotoLike[];
  }
  | {
    kind: "quick-print";
    config: {
      paper: "A4" | "F4" | "Letter" | "Legal";
      orientation: "portrait" | "landscape";
      margin: number;
      background: string;
    };
    objects: JobObjectLike[];
  };

/** Estimated printed pages for one copy of a job (pure). */
export function estimateJobPages(job: { source: JobSourceLike }): number {
  if (job.source.kind === "quick-print") return 1;
  const { perPage } = job.source.config;
  let pages = 0;
  let run = 0;
  for (const photo of job.source.photos) {
    if (photo.pdfPage !== undefined) {
      if (run) {
        pages += 1;
        run = 0;
      }
      pages += 1;
    } else {
      run += 1;
      if (run >= perPage) {
        pages += 1;
        run = 0;
      }
    }
  }
  if (run) pages += 1;
  return pages;
}

export const PAPER_MM: Record<string, { width: number; height: number }> = {
  A3: { width: 297, height: 420 },
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  F4: { width: 215, height: 330 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
  "2R": { width: 64, height: 89 },
  "3R": { width: 89, height: 127 },
  "4R": { width: 102, height: 152 },
  "5R": { width: 127, height: 178 },
  "6R": { width: 152, height: 203 },
  "8R": { width: 203, height: 254 },
  "10R": { width: 254, height: 305 },
  "11R": { width: 279, height: 356 },
  "12R": { width: 305, height: 381 },
  "4x6": { width: 102, height: 152 },
  "5x7": { width: 127, height: 178 },
  "6x8": { width: 152, height: 203 },
  "8x10": { width: 203, height: 254 },
};

export function paperMm(label: string): { label: string; width: number; height: number } {
  const dims = PAPER_MM[label] ?? PAPER_MM.A4;
  return { label, width: dims.width, height: dims.height };
}

/** Snapshot editor objects into job objects (drops editor-only fields). */
export function toJobObjects(objects: Array<JobObjectLike & { id?: string; lockAspect?: boolean }>): JobObjectLike[] {
  return objects.map((item) => ({
    kind: item.kind,
    src: item.src,
    name: item.name,
    naturalWidth: item.naturalWidth,
    naturalHeight: item.naturalHeight,
    x: item.x,
    y: item.y,
    width: item.width,
    height: item.height,
    rotation: item.rotation,
    shape: item.shape,
    fit: item.fit,
    cropScale: item.cropScale,
    cropX: item.cropX,
    cropY: item.cropY,
    zIndex: item.zIndex,
  }));
}
