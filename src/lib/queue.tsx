// Print Queue: an in-memory job list that collects work from Quick Print and
// Photo Sheet so operators can batch, price, and print many jobs at once.
// Jobs hold their sources (blobs / data URLs) in memory only — nothing is
// persisted, so closing the tab clears everything.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type QueueJobKind = "photo-sheet" | "quick-print";

export interface JobPhoto {
  blob: Blob;
  name: string;
  /** Pixels for photos, PDF points for PDF pages (pdfPage is set). */
  width: number;
  height: number;
  pdfPage?: number;
}

export interface JobObject {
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

export interface PhotoSheetJobSource {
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
  photos: JobPhoto[];
}

export interface QuickPrintJobSource {
  kind: "quick-print";
  config: {
    paper: "A4" | "F4" | "Letter" | "Legal";
    orientation: "portrait" | "landscape";
    margin: number;
    background: string;
  };
  objects: JobObject[];
}

export interface QueueJob {
  id: string;
  name: string;
  createdAt: number;
  copies: number;
  /** Price Desk service used to price this job (user-managed prices only). */
  serviceId?: string;
  source: PhotoSheetJobSource | QuickPrintJobSource;
}

export {
  estimateJobPages,
  toJobObjects,
  paperMm as jobPaperMm,
  PAPER_MM,
} from "./queue-model";
export type { JobObjectLike as CanvasObjectLike } from "./queue-model";

function makeId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);
}

interface QueueValue {
  jobs: QueueJob[];
  addJob: (job: { name: string; source: QueueJob["source"]; serviceId?: string; copies?: number }) => QueueJob;
  removeJob: (id: string) => void;
  moveJob: (id: string, direction: -1 | 1) => void;
  updateJob: (id: string, patch: Partial<Pick<QueueJob, "name" | "copies" | "serviceId">>) => void;
  clearJobs: () => void;
}

const QueueContext = createContext<QueueValue | null>(null);

export function QueueProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<QueueJob[]>([]);

  const addJob = useCallback<QueueValue["addJob"]>((input) => {
    const job: QueueJob = {
      id: makeId(),
      name: input.name,
      createdAt: Date.now(),
      copies: input.copies && input.copies > 0 ? Math.min(999, Math.round(input.copies)) : 1,
      serviceId: input.serviceId,
      source: input.source,
    };
    setJobs((current) => [...current, job]);
    return job;
  }, []);

  const removeJob = useCallback((id: string) => {
    setJobs((current) => current.filter((job) => job.id !== id));
  }, []);

  const moveJob = useCallback((id: string, direction: -1 | 1) => {
    setJobs((current) => {
      const index = current.findIndex((job) => job.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moving] = next.splice(index, 1);
      next.splice(target, 0, moving);
      return next;
    });
  }, []);

  const updateJob = useCallback<QueueValue["updateJob"]>((id, patch) => {
    setJobs((current) =>
      current.map((job) => {
        if (job.id !== id) return job;
        const merged = { ...job, ...patch };
        merged.copies = Math.min(999, Math.max(1, Math.round(merged.copies) || 1));
        return merged;
      }),
    );
  }, []);

  const clearJobs = useCallback(() => setJobs([]), []);

  const value = useMemo<QueueValue>(
    () => ({ jobs, addJob, removeJob, moveJob, updateJob, clearJobs }),
    [jobs, addJob, removeJob, moveJob, updateJob, clearJobs],
  );

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
}

export function useQueue(): QueueValue {
  const value = useContext(QueueContext);
  if (!value) throw new Error("useQueue must be used inside QueueProvider");
  return value;
}
