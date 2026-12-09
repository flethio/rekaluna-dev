import { useState } from 'react';
import { useEditor } from '../editor/Editor';
import { useDoc } from '../editor/hooks';
import { Icon } from '../ui/icons';
import { useEscape } from '../ui/useEscape';
import type { ExportFormat } from '../export/exporters';
import { resolvePrintLayout, type PrintLayoutOptions, type PrintOrientation, type PrintPaper, type PrintScaling } from '../export/print-layout';
import { track } from '../stats/client';

const FORMATS: { id: ExportFormat; name: string; note: string }[] = [
  { id: 'png', name: 'PNG', note: 'Sharp, with transparent backgrounds' },
  { id: 'jpg', name: 'JPG', note: 'Small files for photos' },
  { id: 'webp', name: 'WebP', note: 'Smallest images for the web' },
  { id: 'pdf', name: 'PDF', note: 'For print, links stay clickable' },
  { id: 'svg', name: 'SVG', note: 'Vector, opens in Figma' },
  { id: 'pptx', name: 'PowerPoint', note: 'Editable slides, opens in Keynote' },
  { id: 'video', name: 'MP4 video', note: 'Pages, animation and sound' },
  { id: 'gif', name: 'GIF', note: 'A small looping animation' },
  { id: 'tavla', name: 'Editable project (.opentempl)', note: 'The design and its local image assets, to keep or send' },
];

export function ExportDialog() {
  const editor = useEditor();
  const allPages = useDoc((s) => s.pageOrder);
  const pagesMap = useDoc((s) => s.pages);
  const pageOrder = allPages.filter((id) => !pagesMap[id]?.hidden);
  const meta = useDoc((s) => s.meta);
  const activePageId = editor.state.activePageId && pageOrder.includes(editor.state.activePageId)
    ? editor.state.activePageId
    : pageOrder[0];
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState(1);
  const [transparent, setTransparent] = useState(false);
  const [quality, setQuality] = useState(0.9);
  const [pdfQuality, setPdfQuality] = useState<'standard' | 'print'>('standard');
  const [which, setWhich] = useState<'all' | 'current'>('all');
  const [bleed, setBleed] = useState(false);
  const [printPaper, setPrintPaper] = useState<PrintPaper>('A4');
  const [printOrientation, setPrintOrientation] = useState<PrintOrientation>('auto');
  const [printScaling, setPrintScaling] = useState<PrintScaling>('fit');
  const [printMargins, setPrintMargins] = useState(5);
  const [autoRotate, setAutoRotate] = useState(true);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectedPageIds = which === 'current' ? (activePageId ? [activePageId] : []) : pageOrder;
  const printOptions: PrintLayoutOptions = {
    paper: printPaper,
    orientation: printOrientation,
    scaling: printScaling,
    marginsMm: printMargins,
    autoRotate,
  };
  const printLayout = resolvePrintLayout(meta.width, meta.height, printOptions);
  const close = () => !busy && editor.ui.set({ exportOpen: false });
  useEscape(close);

  const run = async () => {
    setError(null);
    setBusy({ done: 0, total: Math.max(1, selectedPageIds.length) });
    try {
      const { exportDesign } = await import('../export/exporters');
      await exportDesign(editor.doc, {
        format,
        pageIds: selectedPageIds,
        scale,
        transparent,
        quality,
        pdfQuality,
        bleed,
        onProgress: (done, total) => setBusy({ done, total }),
      });
      setBusy(null);
      track('export');
      editor.toast('Exported. Check your downloads.');
      editor.ui.set({ exportOpen: false });
    } catch (e) {
      setBusy(null);
      setError(String((e as Error)?.message ?? e));
    }
  };

  const printSelectedPages = async () => {
    if (!selectedPageIds.length) {
      setError('There are no visible pages to print.');
      return;
    }
    setError(null);
    setBusy({ done: 0, total: selectedPageIds.length });
    try {
      const { printDesign } = await import('../export/print');
      await printDesign(editor.doc, selectedPageIds, printOptions, (done, total) => setBusy({ done, total }));
      setBusy(null);
      track('export');
      editor.toast('Print dialog opened. Use the browser print settings to finish.');
    } catch (e) {
      setBusy(null);
      setError(String((e as Error)?.message ?? e));
    }
  };

  const raster = format === 'png' || format === 'jpg' || format === 'webp';
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog" role="dialog" aria-label="Export" style={{ width: 'min(620px, 100%)' }}>
        <div className="dialog-head">
          <h2>Export</h2>
          <button className="icon-btn" onClick={close} title="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="dialog-body">
          {busy ? (
            <div className="empty" style={{ padding: '36px 0' }}>
              <h4>
                Rendering {busy.done} of {busy.total}
              </h4>
              <div style={{ width: 260, height: 4, background: 'var(--line)', borderRadius: 4, overflow: 'hidden', marginTop: 12 }}>
                <div style={{ width: `${(busy.done / Math.max(1, busy.total)) * 100}%`, height: '100%', background: 'var(--ink)', transition: 'width .2s' }} />
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 18 }}>
              <div className="grid-2 format-grid">
                {FORMATS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFormat(f.id)}
                    className={`format-card ${format === f.id ? 'is-on' : ''}`}
                    aria-pressed={format === f.id}
                  >
                    <div style={{ fontWeight: 600 }}>{f.name}</div>
                    <div className="hint">{f.note}</div>
                  </button>
                ))}
              </div>
              <div className="row-between">
                <span className="label">Pages</span>
                <div className="seg" style={{ width: 240 }}>
                  <button className={which === 'all' ? 'is-on' : ''} onClick={() => setWhich('all')}>
                    All {pageOrder.length}
                  </button>
                  <button className={which === 'current' ? 'is-on' : ''} onClick={() => setWhich('current')}>
                    Current page
                  </button>
                </div>
              </div>
              <section className="stack" style={{ gap: 12, padding: 14, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface)' }}>
                <div className="row-between">
                  <span className="label">Print setup</span>
                  <span className="hint tabular">{printLayout.pageWidthMm} × {printLayout.pageHeightMm} mm</span>
                </div>
                <div className="grid-2">
                  <label className="stack" style={{ gap: 6 }}>
                    <span className="hint">Paper size</span>
                    <select className="field" value={printPaper} onChange={(event) => setPrintPaper(event.target.value as PrintPaper)}>
                      <option value="design">Match design size</option>
                      <option value="A3">A3 · 297 × 420 mm</option>
                      <option value="A4">A4 · 210 × 297 mm</option>
                      <option value="A5">A5 · 148 × 210 mm</option>
                      <option value="Letter">US Letter · 8.5 × 11 in</option>
                      <option value="Legal">US Legal · 8.5 × 14 in</option>
                    </select>
                  </label>
                  <label className="stack" style={{ gap: 6 }}>
                    <span className="hint">Orientation</span>
                    <select className="field" value={printOrientation} onChange={(event) => setPrintOrientation(event.target.value as PrintOrientation)}>
                      <option value="auto">Auto · {meta.width > meta.height ? 'landscape' : 'portrait'}</option>
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </label>
                </div>
                <div className="grid-2">
                  <div>
                    <span className="hint">Scaling</span>
                    <div className="seg" style={{ marginTop: 6 }}>
                      <button className={printScaling === 'fit' ? 'is-on' : ''} onClick={() => setPrintScaling('fit')}>Fit</button>
                      <button className={printScaling === 'actual' ? 'is-on' : ''} onClick={() => setPrintScaling('actual')}>Actual size</button>
                    </div>
                  </div>
                  <label className="stack" style={{ gap: 6 }}>
                    <span className="hint">Safe margin</span>
                    <select className="field" value={printMargins} onChange={(event) => setPrintMargins(Number(event.target.value))}>
                      <option value={0}>0 mm · request borderless</option>
                      <option value={5}>5 mm · standard</option>
                      <option value={10}>10 mm · wide</option>
                    </select>
                  </label>
                </div>
                <label className="row-between">
                  <span className="hint">Rotate pages to use paper orientation</span>
                  <button type="button" className={`switch ${autoRotate ? 'is-on' : ''}`} onClick={() => setAutoRotate((value) => !value)} aria-pressed={autoRotate} />
                </label>
                <p className="hint" style={{ margin: 0 }}>
                  Fit scales the full design inside the sheet. Actual size preserves its physical dimensions and may clip if the sheet is smaller. The browser dialog controls printer, copies, and duplex.
                </p>
              </section>
              {raster || format === 'video' ? (
                <div>
                  <div className="row-between">
                    <span className="label">Size</span>
                    <span className="tabular hint">
                      {scale}× · {Math.round(meta.width * scale)} × {Math.round(meta.height * scale)} px
                    </span>
                  </div>
                  <div className="slider-row is-bare">
                    <input
                      type="range"
                      min={0.25}
                      max={4}
                      step={0.25}
                      value={scale}
                      style={{ ['--fill' as string]: `${((scale - 0.25) / 3.75) * 100}%` }}
                      onChange={(e) => setScale(Number(e.target.value))}
                    />
                  </div>
                </div>
              ) : null}
              {format === 'png' || format === 'webp' || format === 'svg' ? (
                <label className="row-between">
                  <span className="label">Transparent background</span>
                  <button className={`switch ${transparent ? 'is-on' : ''}`} onClick={() => setTransparent((t) => !t)} aria-pressed={transparent} />
                </label>
              ) : null}
              {format === 'jpg' || format === 'webp' ? (
                <div>
                  <div className="row-between">
                    <span className="label">Quality</span>
                    <span className="tabular hint">{Math.round(quality * 100)}</span>
                  </div>
                  <div className="slider-row is-bare">
                    <input type="range" min={0.4} max={1} step={0.05} value={quality} style={{ ['--fill' as string]: `${((quality - 0.4) / 0.6) * 100}%` }} onChange={(e) => setQuality(Number(e.target.value))} />
                  </div>
                </div>
              ) : null}
              {format === 'pdf' ? (
                <div className="row-between">
                  <span className="label">Quality</span>
                  <div className="seg" style={{ width: 240 }}>
                    <button className={pdfQuality === 'standard' ? 'is-on' : ''} onClick={() => setPdfQuality('standard')}>
                      Screen
                    </button>
                    <button className={pdfQuality === 'print' ? 'is-on' : ''} onClick={() => setPdfQuality('print')}>
                      Print, 300 dpi
                    </button>
                  </div>
                </div>
              ) : null}
              {format === 'pdf' ? (
                <label className="row-between">
                  <span className="label">Include bleed and crop marks in PDF</span>
                  <button className={`switch ${bleed ? 'is-on' : ''}`} onClick={() => setBleed((b) => !b)} aria-pressed={bleed} />
                </label>
              ) : null}
              {error ? <div style={{ color: 'var(--danger)' }}>{error}</div> : null}
              <div className="grid-2">
                <button className="btn btn-outline btn-block btn-lg" onClick={() => void printSelectedPages()} disabled={!selectedPageIds.length}>
                  <Icon name="print" /> Print {selectedPageIds.length === 1 ? 'page' : 'pages'}
                </button>
                <button className="btn btn-primary btn-block btn-lg" onClick={() => void run()}>
                  <Icon name="download" /> Download {FORMATS.find((f) => f.id === format)?.name}
                </button>
              </div>
              <p className="hint" style={{ margin: 0 }}>
                Rendered on this computer.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
