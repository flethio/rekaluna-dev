import type { DesignDoc } from "../doc/design";
import type { Id } from "../doc/types";
import { pageSvg } from "./render";
import { resolvePrintLayout, type PrintLayoutOptions } from "./print-layout";

const safeTitle = (value: string) => value.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "Untitled design";

export async function printDesign(
  doc: DesignDoc,
  pageIds: Id[],
  options: PrintLayoutOptions,
  onProgress?: (done: number, total: number) => void,
) {
  const snapshot = doc.toSnapshot();
  const pages = pageIds.filter((id) => Boolean(snapshot.pages[id] && !snapshot.pages[id].hidden));
  if (!pages.length) throw new Error("There are no visible pages to print.");

  const title = safeTitle(snapshot.meta.title);
  const layout = resolvePrintLayout(snapshot.meta.width, snapshot.meta.height, options);
  const svgPages: string[] = [];
  for (const [index, pageId] of pages.entries()) {
    svgPages.push(await pageSvg(doc, snapshot, pageId, { idPrefix: `print-${index}-` }));
    onProgress?.(index + 1, pages.length);
  }

  const frame = document.createElement("iframe");
  frame.title = `Print ${title}`;
  frame.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:2147483647;";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  document.body.appendChild(frame);

  const printWindow = frame.contentWindow;
  const printDocument = frame.contentDocument;
  const assetUrls: string[] = [];
  let cleaned = false;
  let cleanupTimer: number | undefined;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (cleanupTimer !== undefined) window.clearTimeout(cleanupTimer);
    printWindow?.removeEventListener("afterprint", cleanup);
    window.removeEventListener("afterprint", cleanup);
    assetUrls.forEach((url) => URL.revokeObjectURL(url));
    if (frame.isConnected) frame.remove();
  };

  try {
    if (!printWindow || !printDocument) throw new Error("The browser could not prepare a print document.");
    printDocument.open();
    printDocument.write("<!doctype html><html><head><meta charset=\"utf-8\"><title></title></head><body></body></html>");
    printDocument.close();
    printDocument.title = `Print ${title}`;

    const styles = printDocument.createElement("style");
    styles.textContent = `
      @page { size: ${layout.pageWidthMm}mm ${layout.pageHeightMm}mm; margin: 0; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      html, body { width: ${layout.pageWidthMm}mm; margin: 0 !important; padding: 0 !important; background: #fff !important; }
      body { font-family: Arial, sans-serif; }
      .print-page { position: relative; width: ${layout.pageWidthMm}mm; height: ${layout.pageHeightMm}mm; margin: 0; padding: 0; overflow: hidden; background: #fff; break-after: page; page-break-after: always; }
      .print-page:last-child { break-after: auto; page-break-after: auto; }
      .print-page img { position: absolute; display: block; max-width: none; max-height: none; transform-origin: center center; }
      @media screen { body { background: #f4f4f5 !important; } }
    `;
    printDocument.head.appendChild(styles);

    const images: HTMLImageElement[] = [];
    for (const [index, svg] of svgPages.entries()) {
      const imageUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
      assetUrls.push(imageUrl);
      const page = printDocument.createElement("section");
      page.className = "print-page";
      page.setAttribute("aria-label", `Page ${index + 1}`);
      const image = printDocument.createElement("img");
      image.src = imageUrl;
      image.alt = `${title}, page ${index + 1}`;
      image.style.left = `${layout.imageLeftMm + layout.imageWidthMm / 2}mm`;
      image.style.top = `${layout.imageTopMm + layout.imageHeightMm / 2}mm`;
      image.style.width = `${layout.sourceWidthMm}mm`;
      image.style.height = `${layout.sourceHeightMm}mm`;
      image.style.transform = `translate(-50%, -50%)${layout.rotated ? " rotate(90deg)" : ""}`;
      page.appendChild(image);
      printDocument.body.appendChild(page);
      images.push(image);
    }

    await Promise.all(images.map((image) => {
      if (typeof image.decode === "function") return image.decode();
      if (image.complete) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        image.addEventListener("load", () => resolve(), { once: true });
        image.addEventListener("error", () => reject(new Error("A page could not be rendered for printing.")), { once: true });
      });
    }));
    if (printDocument.fonts?.ready) await printDocument.fonts.ready;

    await new Promise<void>((resolve) => printWindow.requestAnimationFrame(() => printWindow.requestAnimationFrame(() => resolve())));
    printWindow.addEventListener("afterprint", cleanup, { once: true });
    window.addEventListener("afterprint", cleanup, { once: true });
    cleanupTimer = window.setTimeout(cleanup, 120_000);
    printWindow.focus();
    printWindow.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
