import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
} from "react";
import { createPortal } from "react-dom";
import PdfPagePicker from "./PdfPagePicker";
import { paginate } from "./sheetSequence";
import {
  PAPER_SIZES,
  clampBorder,
  computeSlots,
  gridFor,
  paperSize,
  sheetSize,
  type MmRect,
} from "./photoSheetLayout";
import { buildPdf } from "./photoSheetPdf";
import { buildZip } from "./photoSheetZip";
import {
  buildSheetPages,
  createImageLoader,
  downloadBytes,
  renderSheetJpeg,
  sharePdf,
  type PhotoSheetPage,
} from "./photoSheetRender";
import { Icon } from "../../lib/icons";
import { useStorage } from "../../lib/storage-hooks";
import type { PhotoSheetPrefs, PhotoSheetPaper } from "../../lib/storage";
import { useI18n } from "../../lib/i18n";
import { useToast } from "../../lib/toast";
import { useQueue } from "../../lib/queue";
import PresetBar from "../../components/PresetBar";
import PreflightPanel from "../../components/PreflightPanel";
import { photoSheetPreflight } from "../../lib/preflight";
import { useToolShortcuts } from "../../lib/useToolShortcuts";
import type { Preset } from "../../lib/presets";

interface PhotoImage {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  pdfPage?: number;
}

const PER_PAGE_PRESETS = [1, 2, 4, 6, 8, 9, 12];
const BORDER_CHOICES: Array<0 | 2 | 4> = [0, 2, 4];
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const ptToMm = (points: number) => (points * 25.4) / 72;

function makeId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);
}

async function readPhoto(file: File): Promise<PhotoImage> {
  const src = URL.createObjectURL(file);
  try {
    // Honor EXIF rotation so preview and exports agree on the photo's size.
    let size: { width: number; height: number } | null = null;
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        size = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
      } catch {
        size = null; // fall through to the Image probe
      }
    }
    if (!size) {
      size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const probe = new Image();
        probe.onload = () => resolve({ width: probe.naturalWidth, height: probe.naturalHeight });
        probe.onerror = () => reject(new Error("Could not decode image"));
        probe.src = src;
      });
    }
    return { id: makeId(), name: file.name || "image", src, width: size.width, height: size.height };
  } catch (error) {
    URL.revokeObjectURL(src);
    throw error;
  }
}

function escapeAttribute(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const fmtMm = (value: number) => value.toFixed(3);

/** Inline styles for a photo inside its slot; shared by preview and print output. */
function photoImgStyle(rect: MmRect, borderMm: number, rotate: boolean, fit: PhotoSheetPrefs["fit"]): CSSProperties {
  const border = clampBorder(borderMm, rect);
  const innerW = rect.w - border * 2;
  const innerH = rect.h - border * 2;
  const objectFit = fit === "fit" ? "contain" : "cover";
  if (rotate) {
    return {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: (innerH / innerW) * 100 + "%",
      height: (innerW / innerH) * 100 + "%",
      transform: "translate(-50%, -50%) rotate(90deg)",
      objectFit,
      maxWidth: "none",
      maxHeight: "none",
    };
  }
  return { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit };
}

export default function PhotoSheetBuilder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStorage();
  const { t } = useI18n();
  const toast = useToast();
  const settings = data.settings.photoSheet;

  const [images, setImages] = useState<PhotoImage[]>([]);
  const [selectedPage, setPageIndex] = useState(0);
  const [pdfFiles, setPdfFiles] = useState<{ id: string; file: File }[]>([]);
  const [originalPdfSize, setOriginalPdfSize] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    const allUrls = urls.current;
    return () => {
      allUrls.forEach((url) => URL.revokeObjectURL(url));
      allUrls.clear();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  const updatePrefs = (patch: Partial<PhotoSheetPrefs>) => {
    update((current) => ({
      ...current,
      settings: {
        ...current.settings,
        photoSheet: { ...current.settings.photoSheet, ...patch },
      },
    }));
  };

  // ---- Layout model: one source of truth for preview, print, and exports ----
  const size = useMemo(
    () => sheetSize(settings.paper, settings.orientation),
    [settings.paper, settings.orientation],
  );
  const grid = useMemo(
    () => gridFor(settings.perPage, size.widthMm, size.heightMm),
    [settings.perPage, size],
  );
  const layout = useMemo(
    () => computeSlots(size, grid.cols, grid.rows, settings.gap),
    [size, grid, settings.gap],
  );
  const sheets = useMemo(() => paginate(images, settings.perPage), [images, settings.perPage]);
  const pageCount = sheets.length;
  const pageIndex = Math.min(selectedPage, Math.max(0, pageCount - 1));
  const hasPdf = images.some((image) => image.pdfPage !== undefined);
  const activePaper = paperSize(settings.paper);

  // One source of truth shared with the print queue (job renderer).
  const models = useMemo<PhotoSheetPage[]>(
    () =>
      buildSheetPages(images, {
        paper: settings.paper,
        orientation: settings.orientation,
        perPage: settings.perPage,
        gap: settings.gap,
        borderMm: settings.borderMm,
        fit: settings.fit === "crop" ? "crop" : "fit",
        cutLines: settings.cutLines,
        autoRotate: settings.autoRotate,
        originalPdfSize,
      }),
    [images, settings, originalPdfSize],
  );

  const currentModel = models[pageIndex];
  const pageNumbers = useMemo(
    () => Array.from({ length: pageCount }, (_, index) => index),
    [pageCount],
  );

  // ---- Photo management ----
  const pickFiles = () => inputRef.current?.click();

  const addFiles = async (files: File[]) => {
    const pdfs = files.filter((file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    const rest = files.filter((file) => !pdfs.includes(file));
    if (pdfs.length) {
      setPdfFiles((current) => [...current, ...pdfs.map((file) => ({ file, id: makeId() }))]);
    }

    const candidates = rest.filter((file) => IMAGE_TYPES.has(file.type) || IMAGE_EXT.test(file.name));
    const skipped = rest.length - candidates.length;
    const loaded: PhotoImage[] = [];
    const failed: string[] = [];
    for (const file of candidates) {
      try {
        loaded.push(await readPhoto(file));
      } catch {
        failed.push(file.name);
      }
    }

    if (loaded.length) {
      loaded.forEach((photo) => urls.current.add(photo.src));
      setImages((current) => [...current, ...loaded]);
    }
    if (skipped > 0) {
      toast.push(t("unsupportedFiles").replace("{count}", String(skipped)), "error");
    }
    for (const name of failed.slice(0, 3)) {
      toast.push(t("photoReadError").replace("{name}", name), "error");
    }
  };

  const moveImage = (from: number, to: number) => {
    setImages((current) => {
      if (to < 0 || to >= current.length || from === to) return current;
      const next = [...current];
      const [moving] = next.splice(from, 1);
      next.splice(to, 0, moving);
      return next;
    });
  };

  const removeImage = (index: number) => {
    const target = images[index];
    if (target) {
      URL.revokeObjectURL(target.src);
      urls.current.delete(target.src);
    }
    setImages((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length) void addFiles(files);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragOver(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) {
      void addFiles(files);
      return;
    }
    const sourceValue = event.dataTransfer.getData("text/photo-sheet-index");
    const targetValue = (event.target as HTMLElement).closest?.("[data-drop-index]")?.getAttribute("data-drop-index")
      ?? event.currentTarget.getAttribute("data-drop-index");
    if (!sourceValue || targetValue === null) return;
    const source = Number(sourceValue);
    const target = Number(targetValue);
    if (Number.isInteger(source) && Number.isInteger(target)) moveImage(source, target);
  };

  // ---- Print + export ----
  const renderOptions = {
    borderMm: settings.borderMm,
    fit: settings.fit,
    cutLines: settings.cutLines,
  };

  const renderAllJpegs = async (onProgress: (done: number, total: number) => void) => {
    const loader = createImageLoader();
    try {
      const out: { jpeg: Uint8Array; widthMm: number; heightMm: number }[] = [];
      for (const [index, model] of models.entries()) {
        onProgress(index + 1, models.length);
        out.push({
          jpeg: await renderSheetJpeg(model, renderOptions, loader),
          widthMm: model.widthMm,
          heightMm: model.heightMm,
        });
      }
      return out;
    } finally {
      loader.clear();
    }
  };

  const { addJob } = useQueue();

  const applyPreset = (preset: Preset) => {
    if (preset.target !== "photo-sheet") return;
    updatePrefs({
      paper: preset.paper as PhotoSheetPaper,
      orientation: preset.orientation,
      perPage: preset.perPage,
      gap: preset.gap,
      borderMm: preset.borderMm as 0 | 2 | 4,
      fit: preset.fit === "crop" ? "crop" : "fit",
      cutLines: preset.cutLines,
      autoRotate: preset.autoRotate,
    });
    toast.push(t("presetApplied"), "success");
  };

  const saveCurrentPreset = () => ({
    target: "photo-sheet" as const,
    paper: settings.paper,
    orientation: settings.orientation,
    perPage: settings.perPage,
    gap: settings.gap,
    borderMm: settings.borderMm,
    fit: settings.fit === "crop" ? ("crop" as const) : ("fit" as const),
    cutLines: settings.cutLines,
    autoRotate: settings.autoRotate,
  });

  const preflightIssues = useMemo(
    () =>
      photoSheetPreflight(
        images.map((image) => ({ name: image.name, width: image.width, height: image.height, pdfPage: image.pdfPage })),
        {
          perPage: settings.perPage,
          gap: settings.gap,
          borderMm: settings.borderMm,
          fit: settings.fit === "crop" ? "crop" : "fit",
          autoRotate: settings.autoRotate,
          originalPdfSize,
        },
        { widthMm: layout.cellWidth, heightMm: layout.cellHeight },
      ),
    [images, settings, layout, originalPdfSize],
  );

  const addToQueue = async () => {
    if (!images.length || busy) return;
    try {
      const photos = await Promise.all(
        images.map(async (image) => {
          const blob = await fetch(image.src).then((response) => response.blob());
          return { blob, name: image.name, width: image.width, height: image.height, pdfPage: image.pdfPage };
        }),
      );
      addJob({
        name: `${t("photoSheet")} · ${settings.paper}`,
        source: {
          kind: "photo-sheet",
          config: {
            paper: settings.paper,
            orientation: settings.orientation,
            perPage: settings.perPage,
            gap: settings.gap,
            borderMm: settings.borderMm,
            fit: settings.fit === "crop" ? "crop" : "fit",
            cutLines: settings.cutLines,
            autoRotate: settings.autoRotate,
            originalPdfSize,
          },
          photos,
        },
      });
      toast.push(t("addToQueue"), "success");
    } catch {
      toast.push(t("exportFailed"), "error");
    }
  };

  const printSheets = async () => {
    if (!images.length || busy) return;
    setBusy({ done: 0, total: 1 });

    const frame = document.createElement("iframe");
    frame.title = t("photoSheet");
    frame.style.cssText =
      "position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:2147483647;";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    document.body.appendChild(frame);

    const printWindow = frame.contentWindow;
    const printDocument = frame.contentDocument;
    if (!printWindow || !printDocument) {
      frame.remove();
      setBusy(null);
      return;
    }

    const pages: string[] = [];
    let namedPages = "";
    for (const [index, model] of models.entries()) {
      if (model.kind === "pdf" && model.pdf) {
        const { pdf } = model;
        const width = originalPdfSize ? fmtMm(ptToMm(pdf.width)) : fmtMm(model.widthMm);
        const height = originalPdfSize ? fmtMm(ptToMm(pdf.height)) : fmtMm(model.heightMm);
        const name = "pdf-sheet-" + index;
        if (originalPdfSize) namedPages += "@page " + name + "{size:" + width + "mm " + height + "mm;margin:0}";
        pages.push(
          '<section class="sheet-page pdf-sheet" style="width:' + width + "mm;height:" + height + "mm;"
          + (originalPdfSize ? "page:" + name + ";" : "padding:5mm;")
          + '"><img src="' + escapeAttribute(pdf.src) + '" alt="' + escapeAttribute(pdf.name) + '"></section>',
        );
        continue;
      }

      const cells = model.cells.map((cell) => {
        const { rect } = cell;
        const cellStyle =
          "position:absolute;left:" + fmtMm(rect.x) + "mm;top:" + fmtMm(rect.y)
          + "mm;width:" + fmtMm(rect.w) + "mm;height:" + fmtMm(rect.h) + "mm;overflow:hidden;"
          + (settings.cutLines ? "outline:0.18mm solid #777;" : "");
        if (!cell.photo) return '<div class="photo-cell" style="' + cellStyle + '"></div>';
        const innerStyle = "position:absolute;inset:" + fmtMm(clampBorder(settings.borderMm, rect)) + "mm;";
        const imgStyle = photoImgStyle(rect, settings.borderMm, cell.rotate, settings.fit);
        const imgCss = Object.entries(imgStyle)
          .map(([key, value]) => key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()) + ":" + String(value))
          .join(";");
        return (
          '<div class="photo-cell" style="' + cellStyle + '"><div style="' + innerStyle + '">'
          + '<img src="' + escapeAttribute(cell.photo.src) + '" alt="' + escapeAttribute(cell.photo.name)
          + '" style="' + imgCss + '"></div></div>'
        );
      }).join("");
      pages.push(
        '<section class="sheet-page" style="width:' + fmtMm(model.widthMm) + "mm;height:" + fmtMm(model.heightMm)
        + 'mm"><div class="sheet-grid">' + cells + "</div></section>",
      );
    }

    const printStyles =
      "@page{size:" + size.widthMm + "mm " + size.heightMm + "mm;margin:0}" + namedPages +
      "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
      "html,body{margin:0!important;padding:0!important;background:#fff!important}" +
      ".sheet-page{position:relative;width:" + size.widthMm + "mm;height:" + size.heightMm
      + "mm;overflow:hidden;break-after:page;page-break-after:always;background:#fff}" +
      ".sheet-page:last-child{break-after:auto;page-break-after:auto}" +
      ".sheet-grid{position:absolute;inset:0}" +
      ".pdf-sheet{display:flex;align-items:center;justify-content:center}" +
      ".pdf-sheet img{display:block;width:100%;height:100%;object-fit:contain}";

    printDocument.open();
    printDocument.write(
      "<!doctype html><html><head><meta charset=\"utf-8\"><title>" + escapeAttribute(t("photoSheet"))
      + "</title><style>" + printStyles + "</style></head><body>" + pages.join("") + "</body></html>",
    );
    printDocument.close();

    try {
      await Promise.all(Array.from(printDocument.images).map((image) => {
        if (typeof image.decode === "function") return image.decode().catch(() => undefined);
        if (image.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          image.addEventListener("load", () => resolve(), { once: true });
          image.addEventListener("error", () => resolve(), { once: true });
        });
      }));
    } catch {
      // Continue to print even if a browser cannot decode an image.
    }

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (frame.isConnected) frame.remove();
      setBusy(null);
    };

    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
    );
    printWindow.addEventListener("afterprint", cleanup, { once: true });
    window.addEventListener("afterprint", cleanup, { once: true });
    printWindow.focus();
    try {
      printWindow.print();
    } catch {
      cleanup();
      window.print();
    }
    window.setTimeout(cleanup, 120000);
  };

  const downloadPdf = async () => {
    if (!images.length || busy) return;
    setBusy({ done: 0, total: models.length });
    try {
      const pages = await renderAllJpegs((done, total) => setBusy({ done, total }));
      const bytes = buildPdf(
        pages.map((page) => ({
          jpeg: page.jpeg,
          widthMm: page.widthMm,
          heightMm: page.heightMm,
        })),
      );
      downloadBytes(bytes, "photo-sheet.pdf", "application/pdf");
      toast.push(t("pdfDownloaded"), "success");
    } catch {
      toast.push(t("exportFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  useToolShortcuts({
    onPrint: () => { if (images.length && !busy) void printSheets(); },
    onSave: () => { if (images.length && !busy) void downloadPdf(); },
    enabled: open,
  });

  const downloadJpg = async () => {
    if (!images.length || busy || !currentModel) return;
    setBusy({ done: 1, total: 1 });
    try {
      const loader = createImageLoader();
      try {
        const jpeg = await renderSheetJpeg(currentModel, renderOptions, loader);
        downloadBytes(jpeg, "photo-sheet-page-" + (pageIndex + 1) + ".jpg", "image/jpeg");
        toast.push(t("jpgDownloaded"), "success");
      } finally {
        loader.clear();
      }
    } catch {
      toast.push(t("exportFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  const downloadZip = async () => {
    if (!images.length || busy) return;
    setBusy({ done: 0, total: models.length });
    try {
      const pages = await renderAllJpegs((done, total) => setBusy({ done, total }));
      const bytes = buildZip(
        pages.map((page, index) => ({
          name: "photo-sheet-page-" + (index + 1) + ".jpg",
          bytes: page.jpeg,
        })),
      );
      downloadBytes(bytes, "photo-sheet-pages.zip", "application/zip");
      toast.push(t("zipDownloaded"), "success");
    } catch {
      toast.push(t("exportFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  const shareSheetPdf = async () => {
    if (!images.length || busy) return;
    setBusy({ done: 0, total: models.length });
    try {
      const pages = await renderAllJpegs((done, total) => setBusy({ done, total }));
      const bytes = buildPdf(
        pages.map((page) => ({ jpeg: page.jpeg, widthMm: page.widthMm, heightMm: page.heightMm })),
      );
      const result = await sharePdf(bytes, "photo-sheet.pdf");
      if (result === "shared") toast.push(t("pdfDownloaded"), "success");
      else toast.push(t("shareFallback"), "info");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.push(t("exportFailed"), "error");
      }
    } finally {
      setBusy(null);
    }
  };

  if (!open) return null;

  const progressText = busy
    ? t("renderingPages").replace("{page}", String(Math.max(1, busy.done))).replace("{total}", String(busy.total))
    : images.length
      ? t("photoSheetReady")
      : t("privacyNote");
  const printLabel = pageCount === 1 ? t("printOnePage") : t("photoSheetPrint").replace("{pages}", String(pageCount));

  return createPortal(
    <div
      className="fixed inset-0 z-[100] ps-workspace flex flex-col"
      style={{ background: "var(--canvas)", color: "var(--ink)" }}
      role="dialog"
      aria-modal="true"
      aria-label={t("photoSheet")}
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <header
        className="shrink-0 border-b flex items-center gap-3 px-3 md:px-6 py-3"
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}
      >
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: "var(--ps-accent-soft)", color: "var(--ps-accent)" }}
        >
          <Icon name="image" size="lg" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-base leading-tight">{t("photoSheet")}</h2>
          <p className="text-xs text-muted truncate">{t("photoSheetHint")}</p>
        </div>
        {images.length > 0 && (
          <button className="btn btn-secondary shrink-0" onClick={pickFiles}>
            <Icon name="plus" /> <span className="hidden sm:inline">{t("addPhotos")}</span>
          </button>
        )}
        <button className="btn btn-ghost !p-2 shrink-0" onClick={onClose} aria-label={t("close")} disabled={!!busy}>
          <Icon name="xmark" />
        </button>
      </header>

      {images.length === 0 && !pdfFiles.length ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 md:p-6">
          <div
            className={
              "min-h-full rounded-2xl border-2 border-dashed flex flex-col items-center justify-center text-center p-6 transition-snappy "
              + (dragOver ? "border-[color:var(--ps-accent)]" : "border-[color:var(--line)]")
            }
            style={{ background: dragOver ? "var(--ps-accent-soft)" : "var(--surface)" }}
          >
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
              style={{ background: "var(--ps-accent-soft)", color: "var(--ps-accent)" }}
            >
              <Icon name="image" size="2xl" />
            </div>
            <h3 className="text-lg font-semibold">{t("photoSheetAddFirst")}</h3>
            <p className="text-sm text-muted max-w-sm mt-2">{t("photoSheetAddHint")}</p>
            <button className="btn btn-primary mt-5 px-5 py-3" onClick={pickFiles}>
              <Icon name="plus" /> {t("pdfAddFiles")}
            </button>
            <p className="text-xs text-muted mt-3">{t("pdfDropFiles")}</p>
            <p className="text-xs mt-6 max-w-md flex items-start gap-1.5 justify-center" style={{ color: "var(--muted)" }}>
              <Icon name="shield" className="mt-0.5" /> {t("privacyNote")}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 md:p-5">
          {pdfFiles.length > 0 && (
            <div className="max-w-[1320px] mx-auto">
              <PdfPagePicker
                key={pdfFiles[0].id}
                file={pdfFiles[0].file}
                onSkip={() => setPdfFiles((current) => current.slice(1))}
                onInsert={(pages) => {
                  const entries = pages.map((page) => {
                    urls.current.add(page.src);
                    return {
                      id: makeId(),
                      name: pdfFiles[0].file.name + " · " + t("page") + " " + page.number,
                      src: page.src,
                      width: page.width,
                      height: page.height,
                      pdfPage: page.number,
                    };
                  });
                  setImages((current) => [...current, ...entries]);
                  setPdfFiles((current) => current.slice(1));
                }}
              />
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] gap-4 items-start max-w-[1320px] mx-auto">
            {/* Left: photos + setup */}
            <div className="space-y-4 min-w-0">
              <section className="card px-3 py-2.5">
                <PresetBar
                  target="photo-sheet"
                  userPresets={data.presets}
                  printer={data.printer}
                  onApply={applyPreset}
                  onSaveCurrent={saveCurrentPreset}
                  onSave={(preset) => update((d) => ({ ...d, presets: [...d.presets, preset] }))}
                  onDelete={(id) => update((d) => ({ ...d, presets: d.presets.filter((item) => item.id !== id) }))}
                />
              </section>
              <PreflightPanel issues={preflightIssues} />
              <section className="card p-3 md:p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-sm">{t("photoOrder")}</h3>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="chip num">
                      {images.length} {t(hasPdf ? "pdfItems" : "images")}
                    </span>
                    <button className="btn btn-secondary !py-1.5 !px-2.5 text-xs" onClick={pickFiles}>
                      <Icon name="plus" size="xs" /> {t("addPhotos")}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-muted">{t("reorderHint")}</p>
                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-2">
                  {images.map((image, index) => (
                    <div
                      key={image.id}
                      data-drop-index={index}
                      draggable={!busy}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/photo-sheet-index", String(index));
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setDragOver(false);
                        handleDrop(event);
                      }}
                      className="relative aspect-square rounded-lg overflow-hidden border group"
                      style={{ borderColor: "var(--line)", background: "var(--canvas)" }}
                      title={image.name}
                    >
                      <img src={image.src} alt={image.name} draggable={false} className="w-full h-full object-cover" />
                      {image.pdfPage !== undefined && (
                        <span className="absolute inset-x-0 bottom-0 text-center text-[9px] font-bold text-white bg-black/70 py-0.5">
                          PDF · {image.pdfPage}
                        </span>
                      )}
                      <span className="absolute left-1 top-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold bg-black/65 text-white num">
                        {index + 1}
                      </span>
                      <button
                        type="button"
                        className="absolute right-1 top-1 w-7 h-7 rounded-full bg-white/95 text-slate-700 flex items-center justify-center shadow-sm"
                        title={t(hasPdf ? "pdfRemoveItem" : "removePhoto")}
                        aria-label={t(hasPdf ? "pdfRemoveItem" : "removePhoto") + " " + image.name}
                        onClick={() => removeImage(index)}
                      >
                        <Icon name="xmark" size="xs" />
                      </button>
                      <div className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                        <button
                          type="button"
                          className="w-7 h-7 rounded-md bg-white/95 text-slate-700 flex items-center justify-center disabled:opacity-30"
                          aria-label={t("moveLeft")}
                          disabled={index === 0}
                          onClick={() => moveImage(index, index - 1)}
                        >
                          <Icon name="chevron-left" size="xs" />
                        </button>
                        <button
                          type="button"
                          className="w-7 h-7 rounded-md bg-white/95 text-slate-700 flex items-center justify-center disabled:opacity-30"
                          aria-label={t("moveRight")}
                          disabled={index === images.length - 1}
                          onClick={() => moveImage(index, index + 1)}
                        >
                          <Icon name="chevron-right" size="xs" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="card p-3 md:p-4 space-y-4">
                <h3 className="font-semibold text-sm">{t("photoSheetSettings")}</h3>

                <div>
                  <span className="label">{t("paperAndDirection")}</span>
                  <select
                    className="input mt-1.5"
                    value={settings.paper}
                    onChange={(event) => updatePrefs({ paper: event.target.value as PhotoSheetPrefs["paper"] })}
                  >
                    <optgroup label={t("paperGroupIso")}>
                      {PAPER_SIZES.filter((paper) => paper.group === "iso").map((paper) => (
                        <option key={paper.id} value={paper.id}>
                          {paper.id} — {paper.width} × {paper.height} mm
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={t("paperGroupUs")}>
                      {PAPER_SIZES.filter((paper) => paper.group === "us").map((paper) => (
                        <option key={paper.id} value={paper.id}>
                          {paper.id} — {paper.width} × {paper.height} mm
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={t("paperGroupPhoto")}>
                      {PAPER_SIZES.filter((paper) => paper.group === "photo").map((paper) => (
                        <option key={paper.id} value={paper.id}>
                          {paper.id} ({paper.inches}) — {paper.width} × {paper.height} mm
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <div className="grid grid-cols-2 gap-1.5 mt-2">
                    {(["portrait", "landscape"] as const).map((orientation) => (
                      <button
                        key={orientation}
                        type="button"
                        aria-pressed={settings.orientation === orientation}
                        onClick={() => updatePrefs({ orientation })}
                        className={
                          "rounded-lg border py-2 text-xs font-medium transition-snappy flex items-center justify-center gap-1.5 "
                          + (settings.orientation === orientation
                            ? "border-[color:var(--ps-accent)] text-[color:var(--ps-accent)]"
                            : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")
                        }
                        style={
                          settings.orientation === orientation
                            ? { background: "var(--ps-accent-soft)" }
                            : undefined
                        }
                      >
                        <Icon name={orientation === "portrait" ? "mobile" : "image"} />
                        {t(orientation)}
                        <span className="text-2xs text-muted num">
                          {orientation === "portrait"
                            ? `${activePaper.width}×${activePaper.height}`
                            : `${activePaper.height}×${activePaper.width}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="label">{t("chooseLayout")}</span>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {PER_PAGE_PRESETS.map((count) => (
                      <button
                        key={count}
                        type="button"
                        aria-pressed={settings.perPage === count}
                        onClick={() => updatePrefs({ perPage: count })}
                        className={
                          "chip transition-snappy !rounded-lg num "
                          + (settings.perPage === count
                            ? "!border-[color:var(--ps-accent)] !text-[color:var(--ps-accent)]"
                            : "hover:bg-[color:var(--canvas)]")
                        }
                        style={settings.perPage === count ? { background: "var(--ps-accent-soft)" } : undefined}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted mt-2">
                    {t("customCount")}
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={settings.perPage}
                      onChange={(event) => {
                        const value = event.target.valueAsNumber;
                        if (!Number.isInteger(value)) return;
                        if (value < 1 || value > 30) {
                          toast.push(t("perPageRange"), "error");
                          return;
                        }
                        updatePrefs({ perPage: value });
                      }}
                      className="input !w-20 num"
                    />
                  </label>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <span className="label">{t("gapMm")}</span>
                    <span className="text-xs num text-muted">{settings.gap} mm</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={0.5}
                    value={settings.gap}
                    onChange={(event) => updatePrefs({ gap: Number(event.target.value) })}
                    className="w-full mt-1.5"
                  />
                </div>

                <div>
                  <span className="label">{t("photoBorder")}</span>
                  <div className="grid grid-cols-3 gap-1.5 mt-1.5">
                    {BORDER_CHOICES.map((border) => (
                      <button
                        key={border}
                        type="button"
                        aria-pressed={settings.borderMm === border}
                        onClick={() => updatePrefs({ borderMm: border })}
                        className={
                          "rounded-lg border py-2 text-xs font-medium transition-snappy "
                          + (settings.borderMm === border
                            ? "border-[color:var(--ps-accent)] text-[color:var(--ps-accent)]"
                            : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")
                        }
                        style={settings.borderMm === border ? { background: "var(--ps-accent-soft)" } : undefined}
                      >
                        {border === 0 ? t("borderNone") : border + " mm"}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="label">{t("fitMode")}</span>
                  <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                    {([
                      { key: "fit" as const, icon: "compress", label: t("sheetFit"), hint: t("fitDescription") },
                      { key: "crop" as const, icon: "crop", label: t("sheetCrop"), hint: t("cropDescription") },
                    ]).map((option) => (
                      <button
                        key={option.key}
                        type="button"
                        aria-pressed={settings.fit === option.key}
                        onClick={() => updatePrefs({ fit: option.key })}
                        className={
                          "rounded-lg border p-2.5 text-left transition-snappy "
                          + (settings.fit === option.key
                            ? "border-[color:var(--ps-accent)]"
                            : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")
                        }
                        style={settings.fit === option.key ? { background: "var(--ps-accent-soft)" } : undefined}
                      >
                        <span
                          className="flex items-center gap-1.5 text-xs font-semibold"
                          style={settings.fit === option.key ? { color: "var(--ps-accent)" } : undefined}
                        >
                          <Icon name={option.icon} /> {option.label}
                        </span>
                        <span className="block text-2xs text-muted mt-1 leading-relaxed">{option.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t pt-3" style={{ borderColor: "var(--line)" }}>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.cutLines}
                      onChange={(event) => updatePrefs({ cutLines: event.target.checked })}
                    />
                    {t("cutLines")}
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.autoRotate}
                      onChange={(event) => updatePrefs({ autoRotate: event.target.checked })}
                    />
                    {t("autoRotate")}
                  </label>
                </div>
              </section>
            </div>

            {/* Right: live preview */}
            <section className="card p-3 md:p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-sm mr-auto">{t("sheetPreview")}</h3>
                <span className="chip num">
                  {images.length} {t(hasPdf ? "pdfItems" : "images")}
                </span>
                <span className="chip num">{pageCount} {t("pages")}</span>
                <span className="chip num">
                  {t("perPageChip").replace("{count}", String(settings.perPage))}
                </span>
                <span className="chip num">
                  {settings.paper} · {size.widthMm} × {size.heightMm} mm
                </span>
                <span className="chip">{t(settings.orientation)}</span>
              </div>

              {hasPdf && (
                <label className="flex items-start gap-2 text-xs text-muted">
                  <input
                    className="mt-0.5"
                    type="checkbox"
                    checked={originalPdfSize}
                    onChange={(event) => setOriginalPdfSize(event.target.checked)}
                  />
                  <span>
                    {t("pdfOriginalSize")} <span className="block">{t("pdfSizeHint")}</span>
                  </span>
                </label>
              )}

              <div
                className="rounded-xl p-3 md:p-5 flex justify-center overflow-auto"
                style={{
                  background: "color-mix(in srgb, var(--canvas) 86%, var(--ink))",
                  minHeight: 320,
                }}
              >
                {currentModel ? (
                  currentModel.kind === "pdf" && currentModel.pdf ? (
                    <div
                      className="shrink-0 bg-white shadow-lg flex items-center justify-center"
                      style={{
                        width: "min(100%, 520px)",
                        aspectRatio: currentModel.widthMm + " / " + currentModel.heightMm,
                        padding: originalPdfSize ? 0 : "2.38%",
                      }}
                    >
                      <img
                        className="w-full h-full object-contain"
                        src={currentModel.pdf.src}
                        alt={currentModel.pdf.name}
                        draggable={false}
                      />
                    </div>
                  ) : (
                    <div
                      className="relative shrink-0 bg-white shadow-lg"
                      style={{
                        width: "min(100%, 640px)",
                        aspectRatio: currentModel.widthMm + " / " + currentModel.heightMm,
                      }}
                    >
                      {currentModel.cells.map((cell, index) => {
                        const { rect } = cell;
                        const border = clampBorder(settings.borderMm, rect);
                        return (
                          <div
                            key={index}
                            className="absolute overflow-hidden"
                            style={{
                              left: (rect.x / currentModel.widthMm) * 100 + "%",
                              top: (rect.y / currentModel.heightMm) * 100 + "%",
                              width: (rect.w / currentModel.widthMm) * 100 + "%",
                              height: (rect.h / currentModel.heightMm) * 100 + "%",
                              background: "#fff",
                              outline: settings.cutLines ? "1px solid #92979d" : undefined,
                              border: !cell.photo && !settings.cutLines ? "1px dashed #c8cdd1" : undefined,
                            }}
                            title={cell.photo?.name ?? "+"}
                          >
                            {cell.photo ? (
                              <div className="absolute" style={{ inset: `${(border / rect.h) * 100}% ${(border / rect.w) * 100}%` }}>
                                <img
                                  src={cell.photo.src}
                                  alt={cell.photo.name}
                                  draggable={false}
                                  style={photoImgStyle(rect, border, cell.rotate, settings.fit)}
                                />
                              </div>
                            ) : (
                              <span className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-400 select-none">
                                +
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <p className="text-sm text-muted self-center">{t("photoSheetEmptyHint")}</p>
                )}
              </div>

              {pageCount > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <button
                    className="btn btn-ghost !p-1.5"
                    aria-label={t("previousPage")}
                    disabled={pageIndex === 0}
                    onClick={() => setPageIndex(Math.max(0, pageIndex - 1))}
                  >
                    <Icon name="chevron-left" />
                  </button>
                  <span className="text-xs num whitespace-nowrap">
                    {t("page")} {pageIndex + 1} / {pageCount}
                  </span>
                  <button
                    className="btn btn-ghost !p-1.5"
                    aria-label={t("nextPage")}
                    disabled={pageIndex >= pageCount - 1}
                    onClick={() => setPageIndex(Math.min(pageCount - 1, pageIndex + 1))}
                  >
                    <Icon name="chevron-right" />
                  </button>
                </div>
              )}

              {pageNumbers.length > 1 && (
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label={t("sheetPreview")}>
                  {pageNumbers.map((number) => {
                    const model = models[number];
                    return (
                      <button
                        key={number}
                        role="tab"
                        aria-selected={pageIndex === number}
                        aria-label={t("page") + " " + (number + 1)}
                        className={
                          "shrink-0 rounded-lg border-2 p-1 transition-snappy "
                          + (pageIndex === number ? "border-[color:var(--ps-accent)]" : "border-[color:var(--line)]")
                        }
                        style={{ background: "#fff" }}
                        onClick={() => setPageIndex(number)}
                      >
                        <div
                          className="relative bg-white overflow-hidden"
                          style={{
                            width: 62,
                            aspectRatio: model.widthMm + " / " + model.heightMm,
                          }}
                        >
                          {model.kind === "pdf" && model.pdf ? (
                            <img src={model.pdf.src} alt="" className="w-full h-full object-contain" draggable={false} />
                          ) : (
                            model.cells.map((cell, index) =>
                              cell.photo ? (
                                <img
                                  key={index}
                                  src={cell.photo.src}
                                  alt=""
                                  draggable={false}
                                  className="absolute object-cover"
                                  style={{
                                    left: (cell.rect.x / model.widthMm) * 100 + "%",
                                    top: (cell.rect.y / model.heightMm) * 100 + "%",
                                    width: (cell.rect.w / model.widthMm) * 100 + "%",
                                    height: (cell.rect.h / model.heightMm) * 100 + "%",
                                  }}
                                />
                              ) : null,
                            )
                          )}
                        </div>
                        <div className="text-[10px] text-muted text-center mt-0.5 num">{number + 1}</div>
                      </button>
                    );
                  })}
                </div>
              )}

              <p className="text-xs text-muted leading-relaxed">
                <Icon name="object-group" className="mr-1" />
                {t("photoSheetPrintNote")}
              </p>
            </section>
          </div>
        </div>
      )}

      <footer
        className="shrink-0 border-t px-3 md:px-6 py-3"
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}
      >
        <div className="max-w-[1320px] mx-auto flex flex-col md:flex-row md:items-center gap-2.5 md:gap-4">
          <p className="text-xs leading-relaxed flex items-start gap-1.5 md:flex-1 min-w-0" style={{ color: "var(--muted)" }} aria-live="polite">
            {busy ? (
              <>
                <Icon name="clock" className="mt-0.5" />
                {progressText}
              </>
            ) : (
              <>
                <Icon name="shield" className="mt-0.5" />
                {progressText}
              </>
            )}
          </p>
          <div className="flex flex-wrap items-stretch gap-1.5 md:gap-2">
            <button
              className="btn btn-secondary !py-2.5 flex-col !items-center !gap-0"
              title={t("addToQueue")}
              onClick={() => void addToQueue()}
              disabled={!images.length || !!busy}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <Icon name="layers" /> {t("queueShort")}
              </span>
              <span className="text-2xs opacity-70">{t("addToQueue")}</span>
            </button>
            <button
              className="btn btn-primary !py-2.5 grow md:grow-0"
              onClick={() => void printSheets()}
              disabled={!images.length || !!busy}
            >
              <Icon name="print" /> {printLabel}
            </button>
            <button
              className="btn btn-secondary !py-2.5 flex-col !items-center !gap-0"
              title={t("downloadPdf")}
              onClick={() => void downloadPdf()}
              disabled={!images.length || !!busy}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <Icon name="file-pdf" /> PDF
              </span>
              <span className="text-2xs opacity-70">{t("downloadPdf")}</span>
            </button>
            <button
              className="btn btn-secondary !py-2.5 flex-col !items-center !gap-0"
              title={t("downloadJpg") + " — " + t("thisPage")}
              onClick={() => void downloadJpg()}
              disabled={!images.length || !!busy}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <Icon name="image" /> JPG
              </span>
              <span className="text-2xs opacity-70">{t("thisPage")}</span>
            </button>
            <button
              className="btn btn-secondary !py-2.5 flex-col !items-center !gap-0"
              title={t("downloadZip") + " — " + t("allPages")}
              onClick={() => void downloadZip()}
              disabled={!images.length || !!busy}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <Icon name="download" /> ZIP
              </span>
              <span className="text-2xs opacity-70">{t("allPages")}</span>
            </button>
            <button
              className="btn btn-secondary !py-2.5 flex-col !items-center !gap-0"
              title={t("sharePdf")}
              onClick={() => void shareSheetPdf()}
              disabled={!images.length || !!busy}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <Icon name="share" /> {t("sharePdf")}
              </span>
            </button>
          </div>
        </div>
      </footer>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={handleInput}
      />
    </div>,
    document.body,
  );
}
