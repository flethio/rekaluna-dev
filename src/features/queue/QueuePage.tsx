import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../lib/icons";
import { useQueue, estimateJobPages, type QueueJob } from "../../lib/queue";
import { renderQueuePages } from "./jobRender";
import { buildPdf } from "../quickprint/photoSheetPdf";
import { buildZip } from "../quickprint/photoSheetZip";
import { downloadBytes } from "../quickprint/photoSheetRender";
import { useStorage } from "../../lib/storage-hooks";
import { useToolShortcuts } from "../../lib/useToolShortcuts";
import { format, storage, uid } from "../../lib/storage";
import { useI18n } from "../../lib/i18n";
import { useToast } from "../../lib/toast";

function jobSummary(job: QueueJob): string {
  if (job.source.kind === "quick-print") {
    const { paper, orientation } = job.source.config;
    return `${paper} · ${orientation === "portrait" ? "Portrait" : "Landscape"} · Quick Print`;
  }
  const { paper, orientation, perPage, originalPdfSize } = job.source.config;
  const parts = [paper, orientation === "portrait" ? "Portrait" : "Landscape", `${perPage}/page`];
  if (job.source.photos.some((photo) => photo.pdfPage !== undefined)) parts.push("PDF");
  if (originalPdfSize) parts.push("100%");
  return parts.join(" · ");
}

export default function QueuePage() {
  const { jobs, removeJob, moveJob, updateJob, clearJobs } = useQueue();
  const { data } = useStorage();
  const services = data.services;
  const { t } = useI18n();
  const toast = useToast();
  const nav = useNavigate();
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const totals = useMemo(() => {
    let pages = 0;
    let price = 0;
    const paperUse = new Map<string, { label: string; width: number; height: number; sheets: number }>();
    for (const job of jobs) {
      const jobPages = estimateJobPages(job) * Math.max(1, job.copies);
      pages += jobPages;
      const service = services.find((item) => item.id === job.serviceId);
      if (service) price += service.price * jobPages;
      const dims = jobPaperSummary(job);
      const entry = paperUse.get(dims.label) ?? { ...dims, sheets: 0 };
      entry.sheets += jobPages;
      paperUse.set(dims.label, entry);
    }
    return { pages, price, paperUse: [...paperUse.values()] };
  }, [jobs, services]);

  const pricedJobs = jobs.filter((job) => job.serviceId).length;

  const renderAll = async () => {
    setBusy({ done: 0, total: jobs.length });
    try {
      const pages = await renderQueuePages(jobs, (done, total) => setBusy({ done, total }));
      return pages;
    } finally {
      setBusy(null);
    }
  };

  const printAll = async () => {
    if (!jobs.length || busy) return;
    setBusy({ done: 0, total: jobs.length });
    try {
      const pages = await renderQueuePages(jobs, (done, total) => setBusy({ done, total }));
      const frame = document.createElement("iframe");
      frame.title = t("printQueue");
      frame.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:2147483647;";
      frame.setAttribute("aria-hidden", "true");
      frame.tabIndex = -1;
      document.body.appendChild(frame);
      const printDocument = frame.contentDocument;
      const printWindow = frame.contentWindow;
      if (!printDocument || !printWindow) {
        frame.remove();
        return;
      }

      const sizeNames = new Map<string, string>();
      const sections = pages.map((page) => {
        const key = `${page.widthMm}x${page.heightMm}`;
        if (!sizeNames.has(key)) sizeNames.set(key, "ps" + sizeNames.size);
        return (
          `<section class="page" style="page:${sizeNames.get(key)};width:${page.widthMm}mm;height:${page.heightMm}mm">`
          + `<img src="data:image/jpeg;base64,${base64(page.jpeg)}" alt=""></section>`
        );
      });
      const namedPages = [...sizeNames.entries()].map(([key, name]) => {
        const [w, h] = key.split("x");
        return `@page ${name}{size:${w}mm ${h}mm;margin:0}`;
      }).join("");

      printDocument.open();
      printDocument.write(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>" + t("printQueue")
        + "</title><style>@page{size:A4;margin:0}" + namedPages
        + "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}"
        + "html,body{margin:0!important;padding:0!important;background:#fff!important}"
        + ".page{position:relative;overflow:hidden;break-after:page;page-break-after:always;background:#fff}"
        + ".page:last-child{break-after:auto;page-break-after:auto}"
        + ".page img{display:block;width:100%;height:100%}</style></head><body>"
        + sections.join("") + "</body></html>",
      );
      printDocument.close();
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
      );
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (frame.isConnected) frame.remove();
      };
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
      storage.addRecent({ kind: "print", label: t("printQueue") + " · " + t("printAll"), meta: pages.length + " " + t("pages") });
    } catch {
      toast.push(t("exportFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  const downloadPdf = async () => {
    if (!jobs.length || busy) return;
    try {
      const pages = await renderAll();
      const bytes = buildPdf(pages.map((page) => ({ jpeg: page.jpeg, widthMm: page.widthMm, heightMm: page.heightMm })));
      downloadBytes(bytes, "rekaluna-print-queue.pdf", "application/pdf");
      toast.push(t("pdfDownloaded"), "success");
    } catch {
      toast.push(t("exportFailed"), "error");
    }
  };

  const downloadZip = async () => {
    if (!jobs.length || busy) return;
    try {
      const pages = await renderAll();
      const bytes = buildZip(pages.map((page, index) => ({ name: "rekaluna-queue-page-" + (index + 1) + ".jpg", bytes: page.jpeg })));
      downloadBytes(bytes, "rekaluna-print-queue.zip", "application/zip");
      toast.push(t("zipDownloaded"), "success");
    } catch {
      toast.push(t("exportFailed"), "error");
    }
  };

  const sendTotalToPriceDesk = () => {
    if (!jobs.length) return;
    const items = jobs.map((job) => {
      const jobPages = estimateJobPages(job) * Math.max(1, job.copies);
      const service = services.find((item) => item.id === job.serviceId);
      return {
        id: uid(),
        name: job.name,
        price: service ? service.price * jobPages : 0,
        qty: 1,
        note: service ? `${jobPages} × ${service.name}` : `${jobPages} ${t("pages")}`,
        createdAt: Date.now(),
      };
    });
    nav("/price", { state: { rekalunaAddItems: items } });
  };

  const requestClear = () => {
    if (!jobs.length) return;
    if (confirmClear) {
      clearJobs();
      setConfirmClear(false);
      return;
    }
    setConfirmClear(true);
    if (clearTimer.current) clearTimeout(clearTimer.current);
    clearTimer.current = setTimeout(() => setConfirmClear(false), 4000);
  };

  useToolShortcuts({
    onPrint: () => { if (!busy) void printAll(); },
    onSave: () => { if (!busy) void downloadPdf(); },
  });

  return (
    <div className="max-w-[1200px] mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">{t("printQueue")}</h1>
          <p className="text-sm text-muted mt-1">{t("queueSubtitle")}</p>
        </div>
        {jobs.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-secondary" onClick={requestClear} disabled={!!busy}>
              <Icon name="trash" /> {confirmClear ? t("confirmClearShort") : t("queueClear")}
            </button>
            <button className="btn btn-secondary" onClick={() => void downloadZip()} disabled={!!busy}>
              <Icon name="download" /> ZIP
            </button>
            <button className="btn btn-secondary" onClick={() => void downloadPdf()} disabled={!!busy}>
              <Icon name="file-pdf" /> PDF
            </button>
            <button className="btn btn-primary" onClick={() => void printAll()} disabled={!!busy}>
              <Icon name="print" /> {busy ? t("loading") : t("printAll")}
            </button>
          </div>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="card p-8 md:p-12 text-center">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: "color-mix(in srgb, var(--brand) 10%, transparent)", color: "var(--brand)" }}>
            <Icon name="layers" size="2xl" />
          </div>
          <h2 className="text-lg font-semibold">{t("queueEmptyTitle")}</h2>
          <p className="text-sm text-muted max-w-md mx-auto mt-2 leading-relaxed">{t("queueEmptyHint")}</p>
          <div className="flex flex-wrap justify-center gap-2 mt-5">
            <button className="btn btn-primary" onClick={() => nav("/print?tool=photo-sheet")}>
              <Icon name="image" /> {t("photoSheet")}
            </button>
            <button className="btn btn-secondary" onClick={() => nav("/print")}>
              <Icon name="print" /> {t("quickPrint")}
            </button>
          </div>
          <p className="text-xs text-muted mt-6 flex items-center justify-center gap-1.5">
            <Icon name="shield" /> {t("privacyNote")}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="chip num">{jobs.length} {t("queueJobs")}</span>
              <span className="chip num">{t("queueTotalPages")}: {totals.pages}</span>
              {busy && (
                <span className="chip" role="status">
                  <Icon name="clock" size="xs" /> {t("queueRendering").replace("{done}", String(busy.done)).replace("{total}", String(busy.total))}
                </span>
              )}
            </div>

            {jobs.map((job, index) => {
              const pages = estimateJobPages(job);
              const service = services.find((item) => item.id === job.serviceId);
              return (
                <section key={job.id} className="card p-3 md:p-4">
                  <div className="flex items-start gap-3">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                      style={{ background: "color-mix(in srgb, var(--brand) 10%, transparent)", color: "var(--brand)" }}
                    >
                      <Icon name={job.source.kind === "photo-sheet" ? "image" : "print"} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <input
                        className="w-full bg-transparent font-semibold text-sm rounded-md px-1 -ml-1 py-0.5 hover:bg-[color:var(--canvas)] focus:bg-[color:var(--canvas)] outline-none"
                        value={job.name}
                        aria-label={t("queueJobName")}
                        onChange={(event) => updateJob(job.id, { name: event.target.value })}
                      />
                      <p className="text-xs text-muted mt-0.5 num">{jobSummary(job)}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2.5 text-xs">
                        <span className="text-muted num">{pages} {t("pages")} · {pages * job.copies} {t("queuePrinted")}</span>
                        <label className="flex items-center gap-1.5">
                          <span className="text-muted">{t("jobCopies")}</span>
                          <span className="flex items-center border rounded-lg overflow-hidden" style={{ borderColor: "var(--line)" }}>
                            <button
                              type="button"
                              className="w-7 h-7 flex items-center justify-center hover:bg-[color:var(--canvas)]"
                              aria-label={t("decrease")}
                              onClick={() => updateJob(job.id, { copies: job.copies - 1 })}
                              disabled={job.copies <= 1}
                            >
                              <Icon name="minus" size="xs" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={job.copies}
                              aria-label={t("jobCopies")}
                              onChange={(event) => updateJob(job.id, { copies: Number(event.target.value) })}
                              className="w-10 h-7 text-center num bg-transparent outline-none"
                            />
                            <button
                              type="button"
                              className="w-7 h-7 flex items-center justify-center hover:bg-[color:var(--canvas)]"
                              aria-label={t("increase")}
                              onClick={() => updateJob(job.id, { copies: job.copies + 1 })}
                            >
                              <Icon name="plus" size="xs" />
                            </button>
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5 min-w-0">
                          <span className="text-muted">{t("queuePrice")}</span>
                          <select
                            className="input !py-1 !px-2 text-xs max-w-[190px]"
                            value={job.serviceId ?? ""}
                            onChange={(event) => updateJob(job.id, { serviceId: event.target.value || undefined })}
                          >
                            <option value="">{t("queueNoPrice")}</option>
                            {services.map((service) => (
                              <option key={service.id} value={service.id}>
                                {service.name} · {format.rupiah(service.price)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <span className="text-muted num">
                          {service ? format.rupiah(service.price * pages * job.copies) : t("queueNoPrice")}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        className="btn btn-ghost !p-1.5"
                        aria-label={t("queueMoveUp")}
                        title={t("queueMoveUp")}
                        disabled={index === 0}
                        onClick={() => moveJob(job.id, -1)}
                      >
                        <Icon name="chevron-up" size="sm" />
                      </button>
                      <button
                        className="btn btn-ghost !p-1.5"
                        aria-label={t("queueMoveDown")}
                        title={t("queueMoveDown")}
                        disabled={index === jobs.length - 1}
                        onClick={() => moveJob(job.id, 1)}
                      >
                        <Icon name="chevron-down" size="sm" />
                      </button>
                      <button
                        className="btn btn-ghost !p-1.5"
                        aria-label={t("removePhoto")}
                        title={t("removePhoto")}
                        onClick={() => removeJob(job.id)}
                      >
                        <Icon name="xmark" size="sm" />
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>

          <aside className="card p-4 space-y-4 lg:sticky lg:top-20">
            <h2 className="font-semibold text-sm">{t("queueTotals")}</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-muted">{t("queueTotalPages")}</span>
                <span className="font-semibold num">{totals.pages}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted">{t("queuePrice")}</span>
                <span className="font-semibold num">
                  {pricedJobs ? format.rupiah(totals.price) : t("queueNoPrice")}
                </span>
              </div>
            </div>
            <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--line)" }}>
              <div className="label">{t("queuePaperUsage")}</div>
              {totals.paperUse.map((entry) => (
                <div key={entry.label} className="flex justify-between gap-2 text-xs">
                  <span className="text-muted num">
                    {entry.label} · {entry.width} × {entry.height} mm
                  </span>
                  <span className="num">{entry.sheets} {t("queueSheets")}</span>
                </div>
              ))}
            </div>
            <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--line)" }}>
              <button className="btn btn-secondary w-full" onClick={sendTotalToPriceDesk}>
                <Icon name="calculator" /> {t("queueSendToPrice")}
              </button>
              <p className="text-xs text-muted leading-relaxed">{t("queuePriceHint")}</p>
            </div>
            <p className="text-xs text-muted leading-relaxed border-t pt-3" style={{ borderColor: "var(--line)" }}>
              <Icon name="shield" className="mr-1" />{t("queuePrivacyNote")}
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}

function jobPaperSummary(job: QueueJob): { label: string; width: number; height: number } {
  const table: Record<string, { width: number; height: number }> = {
    A3: { width: 297, height: 420 }, A4: { width: 210, height: 297 }, A5: { width: 148, height: 210 },
    F4: { width: 215, height: 330 }, Letter: { width: 215.9, height: 279.4 }, Legal: { width: 215.9, height: 355.6 },
    "2R": { width: 64, height: 89 }, "3R": { width: 89, height: 127 }, "4R": { width: 102, height: 152 },
    "5R": { width: 127, height: 178 }, "6R": { width: 152, height: 203 }, "8R": { width: 203, height: 254 },
    "10R": { width: 254, height: 305 }, "11R": { width: 279, height: 356 }, "12R": { width: 305, height: 381 },
    "4x6": { width: 102, height: 152 }, "5x7": { width: 127, height: 178 }, "6x8": { width: 152, height: 203 }, "8x10": { width: 203, height: 254 },
  };
  const label = job.source.kind === "quick-print" ? job.source.config.paper : job.source.config.paper;
  const dims = table[label] ?? table.A4;
  return { label, width: dims.width, height: dims.height };
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
