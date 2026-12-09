import { useEffect, useState } from "react";
import type { Element, ImageElement, Page, TextElement } from "../doc/types";
import { useEditor, useDoc, useUI } from "../engine/context";
import { PRINT_FORMATS, formatPixels, orientationFor } from "../doc/formats";
import { Icon } from "../../../lib/icons";
import { useEditorCopy } from "../ui/copy";
import { mmToPx, pxToMm, pxToPt, ptToPx, roundTo } from "../print/units";

const FONTS = ["Arial", "Georgia", "Times New Roman", "Verdana", "Tahoma", "Trebuchet MS", "Courier New"];

export function PagePanel() {
  const editor = useEditor();
  const c = useEditorCopy();
  const activePageId = useUI((state) => state.activePageId);
  const selection = useUI((state) => state.selection);
  const page = useDoc((snapshot) => snapshot.pages[activePageId ?? ""]);
  const meta = useDoc((snapshot) => snapshot.meta);
  const selected = useDoc((snapshot) => selection.map((id) => snapshot.elements[id]).filter((el): el is Element => !!el));

  if (!page) return null;
  if (selected.length > 1) return <MultiSelectionPanel count={selected.length} />;
  if (selected.length === 1) return <ElementProperties key={selected[0].id} element={selected[0]} />;

  const orientation = orientationFor(meta.width, meta.height);
  const print = page.print ?? { safeMarginMm: 5, bleedMm: 0, cropMarks: false };
  const backgroundColor = page.background.type === "solid" ? page.background.color : "#FFFFFF";
  const formatValue = meta.formatId && PRINT_FORMATS.some((format) => format.id === meta.formatId) ? meta.formatId : "custom";

  const changeFormat = (id: string) => {
    const format = PRINT_FORMATS.find((item) => item.id === id);
    if (!format) return;
    const dimensions = formatPixels(format, orientation);
    editor.setPageSize(pxToMm(dimensions.width), pxToMm(dimensions.height), format.id);
  };
  const changeOrientation = (next: "portrait" | "landscape") => {
    if (next === orientation) return;
    editor.setPageSize(pxToMm(meta.height), pxToMm(meta.width), meta.formatId);
  };
  const setPrint = (patch: Partial<NonNullable<Page["print"]>>) => editor.updatePage({ print: { ...print, ...patch } });

  return (
    <div className="editor-properties-panel">
      <section className="editor-property-section">
        <h3>{c("pageSettings")}</h3>
        <label className="editor-field-label">{c("paper")}
          <select className="editor-input" value={formatValue} onChange={(event) => changeFormat(event.target.value)}>
            <option value="custom">{c("custom")}</option>
            <optgroup label="Paper">
              {PRINT_FORMATS.filter((format) => format.category === "paper").map((format) => <option key={format.id} value={format.id}>{format.label}</option>)}
            </optgroup>
            <optgroup label="Photo">
              {PRINT_FORMATS.filter((format) => format.category === "photo").map((format) => <option key={format.id} value={format.id}>{format.label}</option>)}
            </optgroup>
          </select>
        </label>
        <div className="editor-segment-control" aria-label={c("orientation")}>
          {(["portrait", "landscape"] as const).map((direction) => (
            <button key={direction} className={orientation === direction ? "is-active" : ""} onClick={() => changeOrientation(direction)} aria-pressed={orientation === direction}>{c(direction)}</button>
          ))}
        </div>
        <div className="editor-two-fields">
          <NumberField label={`${c("width")} (${c("mm")})`} value={roundTo(pxToMm(meta.width), 2)} step={0.1} onCommit={(value) => editor.setPageSize(value, pxToMm(meta.height), undefined)} />
          <NumberField label={`${c("height")} (${c("mm")})`} value={roundTo(pxToMm(meta.height), 2)} step={0.1} onCommit={(value) => editor.setPageSize(pxToMm(meta.width), value, undefined)} />
        </div>
        <p className="editor-field-note">{c("pageDetails")}</p>
      </section>

      <section className="editor-property-section">
        <h3>{c("pageBackground")}</h3>
        <ColorField label={c("pageBackground")} value={backgroundColor} onChange={(color) => editor.updatePage({ background: { type: "solid", color } })} />
      </section>

      <section className="editor-property-section">
        <h3>{c("print")}</h3>
        <NumberField label={`${c("safeMargin")} (${c("mm")})`} value={print.safeMarginMm} min={0} max={40} step={0.5} onCommit={(value) => setPrint({ safeMarginMm: value })} />
        <NumberField label={`${c("bleed")} (${c("mm")})`} value={print.bleedMm} min={0} max={10} step={0.5} onCommit={(value) => setPrint({ bleedMm: value })} />
        <label className="editor-check-row"><input type="checkbox" checked={print.cropMarks} onChange={(event) => setPrint({ cropMarks: event.target.checked })} /> <span>{c("cropMarks")}</span></label>
      </section>
    </div>
  );
}

function ElementProperties({ element }: { element: Element }) {
  const editor = useEditor();
  const c = useEditorCopy();
  const [keepAspect, setKeepAspect] = useState(element.keepAspect ?? element.type === "image");
  useEffect(() => setKeepAspect(element.keepAspect ?? element.type === "image"), [element.keepAspect, element.type]);
  const updatePosition = (key: "x" | "y", mm: number) => editor.update(element.id, { [key]: mmToPx(mm) } as Partial<Element>);
  const updateSize = (key: "w" | "h", value: number) => {
    const current = editor.s.elements[element.id];
    if (!current) return;
    let nextWidth = key === "w" ? mmToPx(value) : current.w;
    let nextHeight = key === "h" ? mmToPx(value) : current.h;
    if (keepAspect && current.w > 0 && current.h > 0) {
      if (key === "w") nextHeight = nextWidth * current.h / current.w;
      else nextWidth = nextHeight * current.w / current.h;
    }
    editor.update(element.id, { w: nextWidth, h: nextHeight });
  };
  const label = element.type === "image" ? c("photo") : element.type === "text" ? c("text") : element.type === "line" ? c("line") : element.type === "shape" ? element.shape : c("selectedObject");

  return (
    <div className="editor-properties-panel">
      <section className="editor-property-section editor-selected-heading">
        <h3>{c("selectedObject")}</h3><span className="editor-selection-count">{label}</span>
        <input className="editor-input" aria-label={c("rename")} value={element.name ?? ""} placeholder={label} onChange={(event) => editor.update(element.id, { name: event.target.value || undefined })} />
      </section>

      {element.type === "text" ? <TextProperties element={element} /> : null}
      {element.type === "image" ? <ImageProperties element={element} /> : null}
      {element.type === "shape" ? <ShapeProperties element={element} /> : null}
      {element.type === "line" ? <LineProperties element={element} /> : null}

      <section className="editor-property-section">
        <h3>{c("position")}</h3>
        <div className="editor-two-fields">
          <NumberField label={`X (${c("mm")})`} value={roundTo(pxToMm(element.x), 2)} step={0.1} onCommit={(value) => updatePosition("x", value)} />
          <NumberField label={`Y (${c("mm")})`} value={roundTo(pxToMm(element.y), 2)} step={0.1} onCommit={(value) => updatePosition("y", value)} />
          <NumberField label={`${c("width")} (${c("mm")})`} value={roundTo(pxToMm(element.w), 2)} min={0.5} step={0.1} onCommit={(value) => updateSize("w", value)} />
          <NumberField label={`${c("height")} (${c("mm")})`} value={roundTo(pxToMm(element.h), 2)} min={0.5} step={0.1} onCommit={(value) => updateSize("h", value)} />
        </div>
        <label className="editor-check-row"><input type="checkbox" checked={keepAspect} onChange={(event) => { setKeepAspect(event.target.checked); editor.update(element.id, { keepAspect: event.target.checked }); }} /> <span>{c("lockRatio")}</span></label>
        <NumberField label={`${c("rotation")} (°)`} value={roundTo(element.rotation, 1)} step={1} onCommit={(value) => editor.update(element.id, { rotation: ((value % 360) + 360) % 360 })} />
        <div className="editor-align-buttons">
          <button className="editor-button" title={c("centerHorizontal")} onClick={() => editor.alignToPage("horizontal")}><Icon name="arrows" /> {c("center")}</button>
          <button className="editor-button" title={c("centerVertical")} onClick={() => editor.alignToPage("vertical")}><Icon name="arrows" /> ↕</button>
        </div>
      </section>

      <section className="editor-property-section editor-action-row">
        <button className="editor-button" onClick={() => editor.duplicateSelected()}><Icon name="copy" /> {c("duplicate")}</button>
        <button className="editor-button editor-button-danger" onClick={() => editor.deleteSelected()}><Icon name="trash" /> {c("delete")}</button>
      </section>
    </div>
  );
}

function TextProperties({ element }: { element: TextElement }) {
  const editor = useEditor();
  const c = useEditorCopy();
  return (
    <section className="editor-property-section">
      <h3>{c("text")}</h3>
      <label className="editor-field-label">{c("font")}
        <select className="editor-input" value={element.fontFamily} onChange={(event) => editor.update(element.id, { fontFamily: event.target.value })}>{FONTS.map((font) => <option key={font}>{font}</option>)}</select>
      </label>
      <div className="editor-two-fields">
        <NumberField label={c("fontSize")} value={roundTo(pxToPt(element.fontSize), 1)} min={4} max={300} step={1} onCommit={(value) => editor.update(element.id, { fontSize: ptToPx(value) })} />
        <label className="editor-field-label">Weight<select className="editor-input" value={element.fontWeight} onChange={(event) => editor.update(element.id, { fontWeight: Number(event.target.value) })}><option value={400}>Regular</option><option value={500}>Medium</option><option value={700}>Bold</option></select></label>
      </div>
      <ColorField label={c("textColor")} value={element.color} onChange={(color) => editor.update(element.id, { color })} />
      <div className="editor-segment-control editor-align-control" aria-label={c("align")}>
        {(["left", "center", "right"] as const).map((align) => <button key={align} className={element.align === align ? "is-active" : ""} aria-pressed={element.align === align} onClick={() => editor.update(element.id, { align })}>{c(align)}</button>)}
      </div>
      <div className="editor-inline-checks">
        <label><input type="checkbox" checked={element.italic} onChange={(event) => editor.update(element.id, { italic: event.target.checked })} /> Italic</label>
        <label><input type="checkbox" checked={element.underline} onChange={(event) => editor.update(element.id, { underline: event.target.checked })} /> Underline</label>
      </div>
      <button className="editor-button editor-full-button" onClick={() => editor.ui.set({ editingTextId: element.id })}><Icon name="edit" /> {c("text")}</button>
    </section>
  );
}

function ImageProperties({ element }: { element: ImageElement }) {
  const editor = useEditor();
  const c = useEditorCopy();
  return (
    <section className="editor-property-section">
      <h3>{c("photo")}</h3>
      <div className="editor-segment-control"><button className={element.fit === "contain" ? "is-active" : ""} onClick={() => editor.fitSelectedImage("contain")}>{c("fit")}</button><button className={element.fit !== "contain" ? "is-active" : ""} onClick={() => editor.fitSelectedImage("cover")}>{c("fill")}</button></div>
      {element.assetId ? <button className="editor-button editor-full-button" onClick={() => editor.ui.set({ cropId: element.id })}><Icon name="crop" /> {c("crop")}</button> : <p className="editor-field-note">Drop an image onto this frame to fill it.</p>}
      <NumberField label={`${c("borderWidth")} (${c("mm")})`} value={roundTo(pxToMm(element.border?.width ?? 0), 2)} min={0} max={20} step={0.1} onCommit={(value) => editor.update(element.id, { border: value <= 0 ? null : { color: element.border?.color ?? "#9C1C26", width: mmToPx(value), dash: "solid" } })} />
      {element.border?.width ? <ColorField label={c("borderColor")} value={element.border.color} onChange={(color) => editor.update(element.id, { border: { ...element.border!, color } })} /> : null}
      <NumberField label={`Corner radius (${c("mm")})`} value={roundTo(pxToMm(element.radius), 2)} min={0} max={100} step={0.5} onCommit={(value) => editor.update(element.id, { radius: mmToPx(value) })} />
    </section>
  );
}

function ShapeProperties({ element }: { element: Extract<Element, { type: "shape" }> }) {
  const editor = useEditor();
  const c = useEditorCopy();
  return (
    <section className="editor-property-section">
      <h3>{c("fillColor")}</h3>
      <ColorField label={c("fillColor")} value={element.fill.type === "solid" ? element.fill.color : "#9C1C26"} onChange={(color) => editor.update(element.id, { fill: { type: "solid", color } })} />
      <NumberField label={`${c("borderWidth")} (${c("mm")})`} value={roundTo(pxToMm(element.stroke?.width ?? 0), 2)} min={0} max={20} step={0.1} onCommit={(value) => editor.update(element.id, { stroke: value <= 0 ? null : { color: element.stroke?.color ?? "#202124", width: mmToPx(value), dash: "solid" } })} />
      {element.stroke?.width ? <ColorField label={c("borderColor")} value={element.stroke.color} onChange={(color) => editor.update(element.id, { stroke: { ...element.stroke!, color } })} /> : null}
    </section>
  );
}

function LineProperties({ element }: { element: Extract<Element, { type: "line" }> }) {
  const editor = useEditor();
  const c = useEditorCopy();
  return <section className="editor-property-section"><h3>{c("line")}</h3><ColorField label={c("fillColor")} value={element.color} onChange={(color) => editor.update(element.id, { color })} /><NumberField label={`${c("borderWidth")} (${c("mm")})`} value={roundTo(pxToMm(element.width), 2)} min={0.1} max={50} step={0.1} onCommit={(value) => editor.update(element.id, { width: mmToPx(value) })} /><label className="editor-check-row"><input type="checkbox" checked={element.end !== "none"} onChange={(event) => editor.update(element.id, { end: event.target.checked ? "arrow" : "none" })} /> <span>Arrow head</span></label></section>;
}

function MultiSelectionPanel({ count }: { count: number }) {
  const editor = useEditor();
  const c = useEditorCopy();
  return <div className="editor-properties-panel"><section className="editor-property-section"><h3>{c("selectedObject")}</h3><p className="editor-selection-count">{count} objects selected</p><p className="editor-field-note">Drag to move together, or use the corner handles to scale proportionally.</p><div className="editor-align-buttons"><button className="editor-button" onClick={() => editor.alignToPage("horizontal")}>{c("centerHorizontal")}</button><button className="editor-button" onClick={() => editor.alignToPage("vertical")}>{c("centerVertical")}</button></div></section><section className="editor-property-section editor-action-row"><button className="editor-button" onClick={() => editor.duplicateSelected()}><Icon name="copy" /> {c("duplicate")}</button><button className="editor-button editor-button-danger" onClick={() => editor.deleteSelected()}><Icon name="trash" /> {c("delete")}</button></section></div>;
}

function NumberField({ label, value, onCommit, min, max, step = 1 }: { label: string; value: number; onCommit: (value: number) => void; min?: number; max?: number; step?: number }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const parsed = Number(draft);
    if (Number.isFinite(parsed) && parsed !== value) onCommit(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, parsed)));
    else setDraft(String(value));
  };
  return <label className="editor-field-label">{label}<input className="editor-input" type="number" value={draft} min={min} max={max} step={step} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") (event.target as HTMLInputElement).blur(); }} /></label>;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  return <label className="editor-color-field"><span>{label}</span><input type="color" value={/^#[\da-f]{6}$/i.test(value) ? value : "#ffffff"} onChange={(event) => onChange(event.target.value)} /></label>;
}
