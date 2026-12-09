import { useEffect, useEffectEvent, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { createPortal } from "react-dom";
import PdfPagePicker from "./PdfPagePicker";
import { paginate } from "./sheetSequence";
import { Icon } from "../../lib/icons";
import { useStorage } from "../../lib/storage-hooks";
import type { PhotoSheetPrefs } from "../../lib/storage";
import { useI18n } from "../../lib/i18n";
import { useToast } from "../../lib/toast";

interface PhotoImage {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  pdfPage?: number;
}

const toMm = (points: number) => (points * 25.4 / 72).toFixed(4);

const PAPER_MM: Record<PhotoSheetPrefs["paper"], { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
  A5: { width: 148, height: 210 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
  "4x6": { width: 101.6, height: 152.4 },
  "5x7": { width: 127, height: 177.8 },
  "6x8": { width: 152.4, height: 203.2 },
  "8x10": { width: 203.2, height: 254 },
};

const PER_PAGE = [2, 4, 6, 9, 16] as const;

function makeId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);
}

function readPhoto(file: File): Promise<PhotoImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.onload = () => {
      const src = String(reader.result ?? "");
      const image = new Image();
      image.onerror = () => reject(new Error("Could not decode image"));
      image.onload = () => resolve({
        id: makeId(),
        name: file.name || "image",
        src,
        width: image.naturalWidth,
        height: image.naturalHeight,
      });
      image.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function escapeAttribute(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load an image for export"));
    image.src = src;
    if (typeof image.decode === "function") image.decode().then(() => resolve(image)).catch(() => undefined);
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser could not encode this export.")), type, quality);
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function drawImageInBox(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
  fit: PhotoSheetPrefs["fit"],
) {
  const sourceRatio = image.naturalWidth / image.naturalHeight;
  const targetRatio = width / height;
  if (fit === "fit") {
    const drawWidth = sourceRatio > targetRatio ? width : height * sourceRatio;
    const drawHeight = sourceRatio > targetRatio ? width / sourceRatio : height;
    context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
    return;
  }

  if (sourceRatio > targetRatio) {
    const sourceWidth = image.naturalHeight * targetRatio;
    const sourceX = (image.naturalWidth - sourceWidth) / 2;
    context.drawImage(image, sourceX, 0, sourceWidth, image.naturalHeight, x, y, width, height);
  } else {
    const sourceHeight = image.naturalWidth / targetRatio;
    const sourceY = (image.naturalHeight - sourceHeight) / 2;
    context.drawImage(image, 0, sourceY, image.naturalWidth, sourceHeight, x, y, width, height);
  }
}

function gridColumns(perPage: PhotoSheetPrefs["perPage"], orientation: PhotoSheetPrefs["orientation"]) {
  if (perPage === 2) return orientation === "portrait" ? 1 : 2;
  if (perPage === 6) return orientation === "portrait" ? 2 : 3;
  return Math.sqrt(perPage);
}

function shouldRotate(image: PhotoImage, cellWidth: number, cellHeight: number, enabled: boolean) {
  if (!enabled || !image.width || !image.height) return false;
  const imageRatio = image.width / image.height;
  const slotRatio = cellWidth / cellHeight;
  const normalDifference = Math.abs(Math.log(slotRatio / imageRatio));
  const rotatedDifference = Math.abs(Math.log(slotRatio / (1 / imageRatio)));
  return rotatedDifference + 0.02 < normalDifference;
}

function PhotoCell({
  image,
  cellWidth,
  cellHeight,
  fit,
  autoRotate,
  cutLines,
  whiteBorder,
  emptyLabel,
}: {
  image?: PhotoImage;
  cellWidth: number;
  cellHeight: number;
  fit: PhotoSheetPrefs["fit"];
  autoRotate: boolean;
  cutLines: boolean;
  whiteBorder: boolean;
  emptyLabel: string;
}) {
  const rotated = image ? shouldRotate(image, cellWidth, cellHeight, autoRotate) : false;
  return (
    <div
      className="relative min-w-0 min-h-0 overflow-hidden flex items-center justify-center"
      style={{
        aspectRatio: cellWidth + " / " + cellHeight,
        border: cutLines ? "1px solid #92979d" : "1px dashed #c8cdd1",
        padding: whiteBorder ? "1mm" : 0,
        background: "#fff",
      }}
      title={image?.name ?? emptyLabel}
    >
      {image ? (
        <img
          src={image.src}
          alt={image.name}
          draggable={false}
          className="block max-w-none max-h-none"
          style={{
            width: rotated ? (cellHeight / cellWidth * 100) + "%" : "100%",
            height: rotated ? (cellWidth / cellHeight * 100) + "%" : "100%",
            objectFit: fit === "fit" ? "contain" : "cover",
            transform: rotated ? "rotate(90deg)" : "none",
            flex: "none",
          }}
        />
      ) : (
        <span className="text-[10px] text-muted select-none">{emptyLabel}</span>
      )}
    </div>
  );
}

export default function PhotoSheetBuilder({ open, onClose, mode = "modal" }: {
  open: boolean;
  onClose: () => void;
  mode?: "modal" | "workspace";
}) {
  const isWorkspace = mode === "workspace";
  const { data, update } = useStorage();
  const { t } = useI18n();
  const toast = useToast();
  const settings = data.settings.photoSheet;
  const [images, setImages] = useState<PhotoImage[]>([]);
  const [selectedPage, setPageIndex] = useState(0);
  const [pdfFiles, setPdfFiles] = useState<{ id: string; file: File }[]>([]);
  const [originalPdfSize, setOriginalPdfSize] = useState(false);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const allUrls = urls.current;
    return () => {
      allUrls.forEach((url) => URL.revokeObjectURL(url));
      allUrls.clear();
    };
  }, []);
  const [dragOver, setDragOver] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "jpg" | "share" | null>(null);
  const isBusy = isPrinting || exporting !== null;
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isBusy, onClose]);

  const updatePrefs = (patch: Partial<PhotoSheetPrefs>) => {
    update((current) => ({
      ...current,
      settings: {
        ...current.settings,
        photoSheet: { ...current.settings.photoSheet, ...patch },
      },
    }));
  };

  const paperBase = PAPER_MM[settings.paper] ?? PAPER_MM.A4;
  const paperWidth = settings.orientation === "portrait" ? paperBase.width : paperBase.height;
  const paperHeight = settings.orientation === "portrait" ? paperBase.height : paperBase.width;
  const columns = gridColumns(settings.perPage, settings.orientation);
  const rows = Math.ceil(settings.perPage / columns);
  const sheets = useMemo(() => paginate(images, settings.perPage), [images, settings.perPage]);
  const pageCount = sheets.length;
  const pageIndex = Math.min(selectedPage, Math.max(0, pageCount - 1));
  const currentSheet = sheets[pageIndex];
  const currentPdf = currentSheet && "pdf" in currentSheet ? currentSheet.pdf : undefined;
  const currentImages = currentSheet && "photos" in currentSheet ? currentSheet.photos : [];
  const hasPdf = images.some((image) => image.pdfPage !== undefined);
  const innerWidth = paperWidth - 10;
  const innerHeight = paperHeight - 10;
  const gap = settings.advancedMode || isWorkspace ? Math.max(0, Math.min(20, settings.gap)) : 3;
  const cellWidth = (innerWidth - gap * (columns - 1)) / columns;
  const cellHeight = (innerHeight - gap * (rows - 1)) / rows;
  const pageNumbers = useMemo(() => Array.from({ length: pageCount }, (_, index) => index), [pageCount]);

  const addFiles = async (files: File[]) => {
    const pdfs = files.filter((file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    if (pdfs.length) setPdfFiles((current) => [...current, ...pdfs.map((file) => ({ file, id: makeId() }))]);
    const selected = files.filter((file) => !pdfs.includes(file) && file.type.startsWith("image/"));
    if (!selected.length) return;
    const loaded = (await Promise.all(selected.map((file) => readPhoto(file).catch(() => null))))
      .filter((item): item is PhotoImage => item !== null);
    if (!loaded.length) return;

    setImages((current) => [...current, ...loaded]);
  };

  const skipPdf = () => setPdfFiles((current) => current.slice(1));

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
    if (target?.pdfPage !== undefined) {
      URL.revokeObjectURL(target.src);
      urls.current.delete(target.src);
    }
    setImages((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setPageIndex(pageIndex);
  };

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length) void addFiles(files);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) {
      void addFiles(files);
      return;
    }
    const sourceValue = event.dataTransfer.getData("text/photo-sheet-index");
    const targetValue = event.currentTarget.getAttribute("data-drop-index");
    if (!sourceValue || targetValue === null) return;
    const source = Number(sourceValue);
    const target = Number(targetValue);
    if (Number.isInteger(source) && Number.isInteger(target)) moveImage(source, target);
  };

  const clearPhotos = () => {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
    setImages([]);
    setPdfFiles([]);
    setPageIndex(0);
  };

  const pageDimensions = (sheet: (typeof sheets)[number]) => {
    if ("pdf" in sheet && originalPdfSize) {
      return { width: Number(toMm(sheet.pdf.width)), height: Number(toMm(sheet.pdf.height)) };
    }
    return { width: paperWidth, height: paperHeight };
  };

  const renderSheetCanvas = async (sheet: (typeof sheets)[number]) => {
    const size = pageDimensions(sheet);
    const pixelPerMm = Math.min(200 / 25.4, 4800 / Math.max(size.width, size.height), Math.sqrt(8_000_000 / (size.width * size.height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(size.width * pixelPerMm));
    canvas.height = Math.max(1, Math.ceil(size.height * pixelPerMm));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The browser could not prepare a print canvas.");
    context.scale(pixelPerMm, pixelPerMm);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, size.width, size.height);

    if ("pdf" in sheet) {
      const image = await loadImage(sheet.pdf.src);
      const margin = originalPdfSize ? 0 : 5;
      drawImageInBox(context, image, margin, margin, size.width - margin * 2, size.height - margin * 2, "fit");
      return { canvas, width: size.width, height: size.height };
    }

    const margin = 5;
    const availableWidth = size.width - margin * 2;
    const availableHeight = size.height - margin * 2;
    const columnsForPage = gridColumns(settings.perPage, settings.orientation);
    const rowsForPage = Math.ceil(settings.perPage / columnsForPage);
    const cellW = (availableWidth - gap * (columnsForPage - 1)) / columnsForPage;
    const cellH = (availableHeight - gap * (rowsForPage - 1)) / rowsForPage;
    const imagePadding = settings.whiteBorder ? 1 : 0;

    for (let index = 0; index < settings.perPage; index += 1) {
      const column = index % columnsForPage;
      const row = Math.floor(index / columnsForPage);
      const x = margin + column * (cellW + gap);
      const y = margin + row * (cellH + gap);
      const image = sheet.photos[index];
      if (image) {
        const loaded = await loadImage(image.src);
        const rotate = shouldRotate(image, cellW, cellH, settings.autoRotate);
        const drawW = cellW - imagePadding * 2;
        const drawH = cellH - imagePadding * 2;
        context.save();
        context.beginPath();
        context.rect(x, y, cellW, cellH);
        context.clip();
        if (rotate) {
          context.translate(x + cellW / 2, y + cellH / 2);
          context.rotate(Math.PI / 2);
          drawImageInBox(context, loaded, -drawH / 2, -drawW / 2, drawH, drawW, settings.fit);
        } else {
          drawImageInBox(context, loaded, x + imagePadding, y + imagePadding, drawW, drawH, settings.fit);
        }
        context.restore();
      }

      if (settings.cutLines) {
        context.save();
        context.strokeStyle = "#777";
        context.lineWidth = 0.18;
        context.strokeRect(x, y, cellW, cellH);
        context.restore();
      }
    }

    return { canvas, width: size.width, height: size.height };
  };

  const buildPdfBlob = async () => {
    if (!sheets.length) throw new Error("There are no print pages to export.");
    const { jsPDF } = await import("jspdf");
    const first = await renderSheetCanvas(sheets[0]);
    const pdf = new jsPDF({
      orientation: first.width >= first.height ? "landscape" : "portrait",
      unit: "mm",
      format: [first.width, first.height],
      compress: true,
    });
    const addPageImage = (page: typeof first) => {
      const jpeg = page.canvas.toDataURL("image/jpeg", 0.94);
      pdf.addImage(jpeg, "JPEG", 0, 0, page.width, page.height, undefined, "FAST");
      page.canvas.width = 0;
      page.canvas.height = 0;
    };
    addPageImage(first);

    for (const sheet of sheets.slice(1)) {
      const page = await renderSheetCanvas(sheet);
      pdf.addPage([page.width, page.height], page.width >= page.height ? "landscape" : "portrait");
      addPageImage(page);
    }
    return pdf.output("blob");
  };

  const runExport = async (kind: "pdf" | "jpg" | "share", action: () => Promise<void>) => {
    if (!images.length || isBusy || pdfFiles.length) return;
    setExporting(kind);
    try {
      await action();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.push(t("exportFailed"), "error");
      }
    } finally {
      setExporting(null);
    }
  };

  const downloadPdf = () => runExport("pdf", async () => {
    const blob = await buildPdfBlob();
    downloadBlob(blob, "rekaluna-photo-sheet.pdf");
  });

  const downloadJpg = () => runExport("jpg", async () => {
    const JSZip = (await import("jszip")).default;
    const archive = new JSZip();
    for (const [index, sheet] of sheets.entries()) {
      const page = await renderSheetCanvas(sheet);
      const blob = await canvasBlob(page.canvas, "image/jpeg", 0.94);
      archive.file(`photo-sheet-${String(index + 1).padStart(2, "0")}.jpg`, blob);
      page.canvas.width = 0;
      page.canvas.height = 0;
    }
    const blob = await archive.generateAsync({ type: "blob", compression: "STORE" });
    downloadBlob(blob, "rekaluna-photo-sheets.zip");
  });

  const sharePdf = () => runExport("share", async () => {
    const blob = await buildPdfBlob();
    const file = new File([blob], "rekaluna-photo-sheet.pdf", { type: "application/pdf" });
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
      downloadBlob(blob, "rekaluna-photo-sheet.pdf");
      toast.push(t("shareNotSupported"));
      return;
    }
    await navigator.share({ files: [file], title: t("photoSheet") });
  });

  const printSheets = async () => {
    if (!images.length || isBusy || pdfFiles.length) return;
    setIsPrinting(true);

    const frame = document.createElement("iframe");
    frame.title = t("photoSheet");
    frame.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:2147483647;";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    document.body.appendChild(frame);

    const printWindow = frame.contentWindow;
    const printDocument = frame.contentDocument;
    if (!printWindow || !printDocument) {
      frame.remove();
      setIsPrinting(false);
      return;
    }

    const pages: string[] = [];
    let namedPages = "";
    for (const [page, sheet] of sheets.entries()) {
      if ("pdf" in sheet) {
        const { pdf } = sheet;
        const width = originalPdfSize ? toMm(pdf.width) : String(paperWidth);
        const height = originalPdfSize ? toMm(pdf.height) : String(paperHeight);
        const name = "pdf-sheet-" + page;
        if (originalPdfSize) namedPages += "@page " + name + "{size:" + width + "mm " + height + "mm;margin:0}";
        pages.push('<section class="sheet-page pdf-sheet" style="width:' + width + 'mm;height:' + height + 'mm;padding:' +
          (originalPdfSize ? "0;page:" + name : "5mm") + '"><img src="' + escapeAttribute(pdf.src) +
          '" alt="' + escapeAttribute(pdf.name) + '"></section>');
        continue;
      }
      const pageImages = sheet.photos;
      const cells = Array.from({ length: settings.perPage }, (_, index) => {
        const image = pageImages[index];
        if (!image) {
          return "<div class=\"photo-cell empty\" aria-hidden=\"true\"></div>";
        }
        const rotated = shouldRotate(image, cellWidth, cellHeight, settings.autoRotate);
        const imageWidth = rotated ? (cellHeight / cellWidth * 100) : 100;
        const imageHeight = rotated ? (cellWidth / cellHeight * 100) : 100;
        const imageStyle = "width:" + imageWidth + "%;height:" + imageHeight + "%;object-fit:" + (settings.fit === "fit" ? "contain" : "cover") + ";transform:" + (rotated ? "rotate(90deg)" : "none") + ";display:block;max-width:none;max-height:none;";
        return "<div class=\"photo-cell" + (settings.cutLines ? " cut-lines" : "") + "\"><img src=\"" + image.src + "\" alt=\"" + escapeAttribute(image.name) + "\" style=\"" + imageStyle + "\"></div>";
      }).join("");
      pages.push("<section class=\"sheet-page\"><div class=\"sheet-grid\">" + cells + "</div></section>");
    }

    const printStyles =
      "@page{size:" + paperWidth + "mm " + paperHeight + "mm;margin:0}" + namedPages +
      "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
      "html,body{margin:0!important;padding:0!important;background:#fff!important}" +
      "body{font-family:Arial,sans-serif}" +
      ".sheet-page{width:" + paperWidth + "mm;height:" + paperHeight + "mm;padding:5mm;overflow:hidden;break-after:page;page-break-after:always;background:#fff}" +
      ".sheet-page:last-child{break-after:auto;page-break-after:auto}" +
      ".sheet-grid{width:100%;height:100%;display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));grid-template-rows:repeat(" + rows + ",minmax(0,1fr));column-gap:" + gap + "mm;row-gap:" + gap + "mm}" +
      ".photo-cell{min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#fff;border:1px solid transparent;padding:" + (settings.whiteBorder ? "1mm" : "0") + "}" +
      ".photo-cell.cut-lines{border:.18mm solid #777}" +
      ".photo-cell.empty{border:1px dashed #d7dce0;background:#fafafa}" +
      ".photo-cell img{display:block}" +
      ".pdf-sheet{display:flex;align-items:center;justify-content:center}.pdf-sheet img{display:block;width:100%;height:100%;object-fit:contain}" +
      "@media screen{body{background:#fff}}";

    printDocument.open();
    printDocument.write("<!doctype html><html><head><meta charset=\"utf-8\"><title>" + t("photoSheet") + "</title><style>" + printStyles + "</style></head><body>" + pages.join("") + "</body></html>");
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
      setIsPrinting(false);
    };

    await new Promise<void>((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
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

  const handlePrintRequest = useEffectEvent(() => { void printSheets(); });

  useEffect(() => {
    if (!open) return;
    const onPrintRequest = () => handlePrintRequest();
    window.addEventListener("rekaluna:print-photo-sheet", onPrintRequest);
    return () => window.removeEventListener("rekaluna:print-photo-sheet", onPrintRequest);
  }, [open]);

  if (!open) return null;

  const printLabel = t("photoSheetPrint").replace("{pages}", String(pageCount));

  return createPortal(
    <div
      className={isWorkspace
        ? "photo-workspace fixed inset-0 z-[100] overflow-y-auto bg-[color:var(--canvas)]"
        : "fixed inset-0 z-[100] backdrop flex items-center justify-center p-2 md:p-5"}
      role="dialog"
      aria-modal="true"
      aria-label={t("photoSheet")}
      onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false); }}
      onDrop={handleDrop}
    >
      <div
        className={isWorkspace
          ? "min-h-full w-full flex flex-col bg-[color:var(--canvas)]"
          : "w-full max-w-[1120px] max-h-[96dvh] overflow-hidden flex flex-col rounded-2xl border shadow-pop"}
        style={{ background: "var(--canvas)", borderColor: "var(--line)" }}
      >
        <header className={"px-4 md:px-5 py-3 border-b flex items-center gap-3 shrink-0 " + (isWorkspace ? "sticky top-0 z-20 md:px-8" : "")} style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--surface) 94%, transparent)", backdropFilter: isWorkspace ? "blur(16px)" : undefined }}>
          {isWorkspace && (
            <button className="btn btn-ghost !p-2" onClick={onClose} aria-label={t("backToQuickPrint")} disabled={isBusy}>
              <Icon name="chevron-left" />
            </button>
          )}
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "var(--brand-soft)", color: "var(--brand)" }}>
            <Icon name="image" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-base">{t("photoSheet")}</h2>
            <p className="text-xs text-muted">{isWorkspace ? t("photoSheetHint") : t("pdfStartHint")}</p>
          </div>
          {images.length > 0 && (
            <button className="btn btn-secondary !py-2 !px-3 text-xs" onClick={() => inputRef.current?.click()} disabled={isBusy}>
              <Icon name="plus" /> {t("pdfAddFiles")}
            </button>
          )}
          {isWorkspace && images.length > 0 && (
            <button className="btn btn-ghost btn-danger !py-2 !px-3 text-xs" onClick={clearPhotos} disabled={isBusy}>
              <Icon name="trash" /> {t("clear")}
            </button>
          )}
          {!isWorkspace && <button className="btn btn-ghost !p-2" onClick={onClose} aria-label={t("close")} disabled={isBusy}><Icon name="xmark" /></button>}
        </header>

        <div className={"min-h-0 overflow-y-auto " + (isWorkspace ? "w-full max-w-[1440px] mx-auto p-4 md:p-7" : "p-3 md:p-5")}>
          {!!pdfFiles.length && (
            <PdfPagePicker key={pdfFiles[0].id} file={pdfFiles[0].file} onSkip={skipPdf} onInsert={(pages) => {
              const entries = pages.map((page) => {
                urls.current.add(page.src);
                return { id: makeId(), name: pdfFiles[0].file.name + " · " + t("page") + " " + page.number,
                  src: page.src, width: page.width, height: page.height, pdfPage: page.number };
              });
              setImages((current) => [...current, ...entries]);
              skipPdf();
            }} />
          )}
          {images.length === 0 ? (!pdfFiles.length && (
            <div className={"min-h-[390px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center text-center p-6 transition-snappy " + (dragOver ? "border-[color:var(--brand)] bg-[color:var(--brand-soft)]" : "border-[color:var(--line)]")} style={{ background: dragOver ? undefined : "var(--surface)" }}>
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4" style={{ background: "var(--brand-soft)", color: "var(--brand)" }}>
                <Icon name="image" size="2xl" />
              </div>
              <h3 className="text-lg font-semibold">{t("pdfStartTitle")}</h3>
              <p className="text-sm text-muted max-w-sm mt-2">{t("pdfStartHint")}</p>
              <button className="btn btn-primary mt-5 px-5 py-3" onClick={() => inputRef.current?.click()}>
                <Icon name="plus" /> {t("pdfAddFiles")}
              </button>
              <p className="text-xs text-muted mt-3">{t("pdfDropFiles")}</p>
            </div>
          )) : (
            <div className="grid grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)] gap-4 items-start">
              <section className="space-y-3 min-w-0">
                <div className="card p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-sm">{t("photoSheetSettings")}</h3>
                    <span className="chip">{images.length} {t(hasPdf ? "pdfItems" : "images")}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="label block mb-1">{t("paperSize")}</span>
                      <select className="input" value={settings.paper} onChange={(event) => updatePrefs({ paper: event.target.value as PhotoSheetPrefs["paper"] })}>
                        {Object.keys(PAPER_MM).map((paperName) => <option key={paperName} value={paperName}>{paperName}</option>)}
                      </select>
                    </label>
                    <div>
                      <span className="label block mb-1">{t("orientation")}</span>
                      <div className="grid grid-cols-2 gap-1">
                        {(["portrait", "landscape"] as const).map((orientation) => (
                          <button
                            key={orientation}
                            type="button"
                            aria-pressed={settings.orientation === orientation}
                            onClick={() => updatePrefs({ orientation })}
                            className={"rounded-lg border py-2 text-xs font-medium transition-snappy " + (settings.orientation === orientation ? "border-[color:var(--brand)] bg-[color:var(--brand-soft)] text-[color:var(--brand)]" : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")}
                          >
                            <Icon name={orientation === "portrait" ? "mobile" : "image"} className="mr-1" />
                            {t(orientation)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="label mb-1.5">{t("chooseLayout")}</div>
                    <div className="grid grid-cols-5 gap-1">
                      {PER_PAGE.map((count) => (
                        <button
                          key={count}
                          type="button"
                          aria-pressed={settings.perPage === count}
                          onClick={() => { updatePrefs({ perPage: count }); setPageIndex(0); }}
                          className={"rounded-lg border py-2.5 text-sm font-semibold transition-snappy " + (settings.perPage === count ? "bg-[color:var(--brand)] text-white border-[color:var(--brand)]" : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="label mb-1.5">{t("photoPlacement")}</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(["fit", "crop"] as const).map((fit) => (
                        <button
                          key={fit}
                          type="button"
                          aria-pressed={settings.fit === fit}
                          onClick={() => updatePrefs({ fit })}
                          className={"rounded-xl border p-2.5 text-left transition-snappy " + (settings.fit === fit ? "border-[color:var(--brand)] bg-[color:var(--brand-soft)]" : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")}
                        >
                          <span className="block text-sm font-semibold">{t(fit === "fit" ? "fit" : "fill")}</span>
                          <span className="block text-[10px] leading-snug text-muted mt-1">{t(fit === "fit" ? "fitDescription" : "cropDescription")}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {(settings.advancedMode || isWorkspace) && (
                    <div className="border-t pt-3 space-y-3" style={{ borderColor: "var(--line)" }}>
                      <div className="label">{t("advancedSettings")}</div>
                      <label className="block text-xs">
                        <span className="flex items-center justify-between text-muted mb-1">
                          <span>{t("gapMm")}</span>
                          <span className="num font-semibold">{gap.toFixed(1)} mm</span>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="12"
                          step="0.5"
                          value={gap}
                          onChange={(event) => updatePrefs({ gap: Number(event.target.value) })}
                          className="w-full"
                        />
                      </label>
                      <label className="flex items-start gap-2 text-xs">
                        <input type="checkbox" checked={settings.autoRotate} onChange={(event) => updatePrefs({ autoRotate: event.target.checked })} />
                        <span>{t("autoRotate")}</span>
                      </label>
                    </div>
                  )}
                  <label className="flex items-start gap-2 border-t pt-3 text-xs cursor-pointer" style={{ borderColor: "var(--line)" }}>
                    <input type="checkbox" checked={settings.whiteBorder} onChange={(event) => updatePrefs({ whiteBorder: event.target.checked })} />
                    <span>{t("whiteBorder")}</span>
                  </label>
                  <label className="flex items-start gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={settings.cutLines} onChange={(event) => updatePrefs({ cutLines: event.target.checked })} />
                    <span>{t("cutLines")}</span>
                  </label>
                </div>

                <div className="card p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-sm">{t(hasPdf ? "pdfPrintOrder" : "photoOrder")}</h3>
                    <span className="text-xs text-muted num">{images.length}</span>
                  </div>
                  <p className="text-[11px] text-muted">{t(hasPdf ? "pdfReorderHint" : "reorderHint")}</p>
                  <div className={"grid gap-2 " + (hasPdf ? "grid-cols-3" : "grid-cols-4 sm:grid-cols-5")}>
                    {images.map((image, index) => (
                      <div
                        key={image.id}
                        data-drop-index={index}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/photo-sheet-index", String(index));
                          event.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setDragOver(false);
                          handleDrop(event);
                        }}
                        className="relative aspect-square rounded-lg overflow-hidden border group"
                        style={{ borderColor: "var(--line)", background: "var(--surface)" }}
                        title={image.name}
                      >
                        <img src={image.src} alt={image.name} draggable={false} className="w-full h-full object-contain" />
                        {image.pdfPage !== undefined && <span className="absolute inset-x-0 top-7 text-center text-[9px] font-bold text-white bg-slate-800/85">PDF · {image.pdfPage}</span>}
                        <span className="absolute left-1 top-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold bg-black/65 text-white">{index + 1}</span>
                        <button
                          type="button"
                          className="absolute right-1 top-1 w-6 h-6 rounded-full bg-white/95 text-slate-700 flex items-center justify-center shadow-sm"
                          title={t(hasPdf ? "pdfRemoveItem" : "removePhoto")}
                          aria-label={t(hasPdf ? "pdfRemoveItem" : "removePhoto") + " " + image.name}
                          onClick={() => removeImage(index)}
                        >
                          <Icon name="xmark" size="xs" />
                        </button>
                        {(settings.advancedMode || hasPdf) && (
                          <div className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                            <button type="button" className="w-6 h-6 rounded-md bg-white/95 text-slate-700 flex items-center justify-center disabled:opacity-30" aria-label={t("moveUp")} disabled={index === 0} onClick={() => moveImage(index, index - 1)}><Icon name="chevron-left" size="xs" /></button>
                            <button type="button" className="w-6 h-6 rounded-md bg-white/95 text-slate-700 flex items-center justify-center disabled:opacity-30" aria-label={t("moveDown")} disabled={index === images.length - 1} onClick={() => moveImage(index, index + 1)}><Icon name="chevron-right" size="xs" /></button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="card p-3 md:p-4 min-w-0 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm">{t("sheetPreview")}</h3>
                    <p className="text-xs text-muted mt-0.5">{images.length} {t(hasPdf ? "pdfItems" : "images")} · {pageCount} {t("pages")}</p>
                  </div>
                  {pageCount > 1 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button className="btn btn-ghost !p-1.5" aria-label={t("previousPage")} disabled={pageIndex === 0} onClick={() => setPageIndex(Math.max(0, pageIndex - 1))}><Icon name="chevron-left" /></button>
                      <span className="text-xs num whitespace-nowrap">{pageIndex + 1} / {pageCount}</span>
                      <button className="btn btn-ghost !p-1.5" aria-label={t("nextPage")} disabled={pageIndex >= pageCount - 1} onClick={() => setPageIndex(Math.min(pageCount - 1, pageIndex + 1))}><Icon name="chevron-right" /></button>
                    </div>
                  )}
                </div>

                {hasPdf && (
                  <label className="flex items-start gap-2 text-xs">
                    <input className="mt-0.5" type="checkbox" checked={originalPdfSize} onChange={(event) => setOriginalPdfSize(event.target.checked)} />
                    <span>{t("pdfOriginalSize")} <span className="block text-muted">{t("pdfSizeHint")}</span></span>
                  </label>
                )}
                <div className="rounded-xl p-3 md:p-4 flex justify-center overflow-auto" style={{ background: "color-mix(in srgb, var(--canvas) 86%, var(--ink))", minHeight: 280 }}>
                  {currentPdf ? (
                    <div className="shrink-0 bg-white shadow-lg flex items-center justify-center"
                      style={{ width: "min(100%, 480px)", aspectRatio: originalPdfSize ? currentPdf.width + " / " + currentPdf.height : paperWidth + " / " + paperHeight,
                        padding: originalPdfSize ? 0 : "2.38%" }}>
                      <img className="w-full h-full object-contain" src={currentPdf.src} alt={currentPdf.name} draggable={false} />
                    </div>
                  ) : <div
                    className="shrink-0 bg-white shadow-lg"
                    style={{
                      width: "min(100%, 620px)",
                      aspectRatio: paperWidth + " / " + paperHeight,
                      padding: "2.38%",
                      display: "grid",
                      gridTemplateColumns: "repeat(" + columns + ", minmax(0, 1fr))",
                      gridTemplateRows: "repeat(" + rows + ", minmax(0, 1fr))",
                      columnGap: (gap / paperWidth * 100) + "%",
                      rowGap: (gap / paperHeight * 100) + "%",
                      alignContent: "stretch",
                    }}
                  >
                    {Array.from({ length: settings.perPage }, (_, index) => (
                      <PhotoCell
                        key={currentImages[index]?.id ?? "empty-" + index}
                        image={currentImages[index]}
                        cellWidth={cellWidth}
                        cellHeight={cellHeight}
                        fit={settings.fit}
                        autoRotate={settings.autoRotate}
                        cutLines={settings.cutLines}
                        whiteBorder={settings.whiteBorder}
                        emptyLabel="+"
                      />
                    ))}
                  </div>}
                </div>

                {pageNumbers.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {pageNumbers.map((number) => (
                      <button
                        key={number}
                        className={"chip shrink-0 " + (pageIndex === number ? "!border-[color:var(--brand)] !text-[color:var(--brand)]" : "")}
                        aria-pressed={pageIndex === number}
                        onClick={() => setPageIndex(number)}
                      >{t("page")} {number + 1}</button>
                    ))}
                  </div>
                )}

                <div className="rounded-lg p-3 text-xs leading-relaxed" style={{ background: "var(--canvas)", color: "var(--muted)" }}>
                  <Icon name="object-group" className="mr-1" />{t(hasPdf ? "pdfPrintNote" : "photoSheetPrintNote")}
                </div>
                <div className="flex flex-col gap-3 border-t pt-3" style={{ borderColor: "var(--line)" }}>
                  <span className="text-xs text-muted">{t(hasPdf ? "pdfLocalNote" : "photoSheetLocalNote")}</span>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {isWorkspace && (
                      <>
                        <button className="btn btn-secondary" onClick={() => void downloadPdf()} disabled={!images.length || isBusy || !!pdfFiles.length}>
                          <Icon name="file-pdf" /> {exporting === "pdf" ? t("exporting") : t("downloadPdf")}
                        </button>
                        <button className="btn btn-secondary" onClick={() => void downloadJpg()} disabled={!images.length || isBusy || !!pdfFiles.length}>
                          <Icon name="download" /> {exporting === "jpg" ? t("exporting") : t("downloadJpg")}
                        </button>
                        <button className="btn btn-secondary" onClick={() => void sharePdf()} disabled={!images.length || isBusy || !!pdfFiles.length}>
                          <Icon name="share" /> {exporting === "share" ? t("exporting") : t("sharePdf")}
                        </button>
                      </>
                    )}
                    <button className="btn btn-primary shrink-0 !py-3" onClick={() => void printSheets()} disabled={!images.length || isBusy || !!pdfFiles.length}>
                      <Icon name="print" /> {isPrinting ? t("loading") : printLabel}
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
        <input ref={inputRef} type="file" accept="image/*,application/pdf,.pdf" multiple className="hidden" onChange={handleInput} />
      </div>
    </div>,
    document.body,
  );
}
