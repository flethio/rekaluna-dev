import { DesignDoc, cloneElements, type Snapshot } from "../doc/design";
import { makeImage, makeLine, makeShape, makeText, TEXT_PRESETS } from "../doc/factory";
import type { Asset, Element, Id, ImageElement, Page, TextElement } from "../doc/types";
import { aabb, unionRects, type Point, type Rect } from "../lib/geom";
import { layoutText } from "../text/layout";
import { createStore, type Store } from "./store";
import { mmToPx } from "../print/units";

export type EditorTool = "select" | "hand" | "text" | "rect" | "ellipse" | "line";
export type InspectorTab = "page" | "layers";

export interface EditorState {
  activePageId: Id | null;
  selection: Id[];
  tool: EditorTool;
  zoom: number;
  autoFit: boolean;
  snap: boolean;
  inspectorTab: InspectorTab;
  cropId: Id | null;
  editingTextId: Id | null;
  dragging: boolean;
  marquee: Rect | null;
  guides: Array<{ axis: "x" | "y"; pos: number; from: number; to: number; kind: string }>;
  exportOpen: boolean;
  previewOpen: boolean;
  mobilePanelOpen: boolean;
  toast: { text: string; id: number } | null;
  revision: number;
  dirty: boolean;
}

const initialState = (doc: DesignDoc): EditorState => ({
  activePageId: doc.snapshot.pageOrder[0] ?? null,
  selection: [],
  tool: "select",
  zoom: 0.5,
  autoFit: true,
  snap: true,
  inspectorTab: "page",
  cropId: null,
  editingTextId: null,
  dragging: false,
  marquee: null,
  guides: [],
  exportOpen: false,
  previewOpen: false,
  mobilePanelOpen: false,
  toast: null,
  revision: 0,
  dirty: false,
});

/**
 * Rekaluna's controller is a print-focused adaptation of OpenTempl's Editor.
 * The document is the only source of truth for page and element data; this
 * small store contains transient interaction state only.
 */
export class EditorSession {
  readonly doc: DesignDoc;
  readonly ui: Store<EditorState>;
  private offDoc: (() => void) | null = null;
  private toastTimer = 0;
  private saveTimer = 0;

  constructor(doc: DesignDoc) {
    this.doc = doc;
    this.ui = createStore(initialState(doc));
    this.offDoc = doc.subscribe(() => {
      const order = doc.snapshot.pageOrder;
      const active = this.ui.get().activePageId;
      const nextPage = !active || !order.includes(active) ? order[0] ?? null : active;
      const selection = this.ui.get().selection.filter((id) => !!doc.snapshot.elements[id]);
      this.ui.set({
        activePageId: nextPage,
        selection,
        revision: this.ui.get().revision + 1,
        dirty: true,
      });
      window.clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => this.ui.set({ dirty: false }), 900);
    });
    // The upstream editor associates a selection with each undo-stack item.
    // Keep the same behavior so undoing a delete/transform restores context.
    doc.undo.on("stack-item-added", (event: { stackItem: { meta: Map<string, unknown> } }) => {
      if (!event.stackItem.meta.has("selection")) event.stackItem.meta.set("selection", this.state.selection);
    });
    doc.undo.on("stack-item-popped", (event: { stackItem: { meta: Map<string, unknown> } }) => {
      const selection = (event.stackItem.meta.get("selection") as Id[] | undefined) ?? [];
      queueMicrotask(() => this.ui.set({ selection: selection.filter((id) => !!this.s.elements[id]) }));
    });
  }

  get s(): Snapshot {
    return this.doc.snapshot;
  }

  get state(): EditorState {
    return this.ui.get();
  }

  selected(): Element[] {
    return this.state.selection.map((id) => this.s.elements[id]).filter((el): el is Element => !!el);
  }

  bounds(ids = this.state.selection): Rect | null {
    return unionRects(ids.map((id) => this.s.elements[id]).filter((el): el is Element => !!el).map((el) => aabb(el)));
  }

  select(ids: Id[], options: { additive?: boolean } = {}) {
    const pageId = ids.length ? this.s.elementPage[ids[ids.length - 1]] : this.state.activePageId;
    let next = [...new Set(ids)].filter((id) => this.s.elements[id] && this.s.elementPage[id] === pageId);
    if (options.additive) {
      const current = this.state.selection;
      const allSelected = next.length > 0 && next.every((id) => current.includes(id));
      next = allSelected ? current.filter((id) => !next.includes(id)) : [...new Set([...current, ...next])];
      const page = next.length ? this.s.elementPage[next[0]] : pageId;
      next = next.filter((id) => this.s.elementPage[id] === page);
    }
    this.ui.set({ selection: next, activePageId: pageId ?? this.state.activePageId, cropId: null, editingTextId: null });
  }

  clearSelection() {
    this.ui.set({ selection: [], cropId: null, editingTextId: null });
  }

  selectAll() {
    const page = this.s.pages[this.state.activePageId ?? ""];
    if (!page) return;
    this.ui.set({ selection: page.elementIds.filter((id) => !this.s.elements[id]?.locked && !this.s.elements[id]?.hidden) });
  }

  setActivePage(id: Id) {
    if (!this.s.pages[id] || id === this.state.activePageId) return;
    this.ui.set({ activePageId: id, selection: [], cropId: null, editingTextId: null, guides: [] });
  }

  addPage(afterId = this.state.activePageId) {
    const index = afterId ? this.s.pageOrder.indexOf(afterId) + 1 : this.s.pageOrder.length;
    const previous = afterId ? this.s.pages[afterId] : undefined;
    const pageId = this.doc.addPage({
      name: `Page ${this.s.pageOrder.length + 1}`,
      ...(previous ? { background: structuredClone(previous.background) } : {}),
      ...(previous?.print ? { print: structuredClone(previous.print) } : {}),
    }, index);
    this.ui.set({ activePageId: pageId, selection: [], inspectorTab: "page" });
    return pageId;
  }

  duplicatePage(pageId = this.state.activePageId) {
    if (!pageId) return null;
    const newPage = this.doc.duplicatePage(pageId);
    if (newPage) this.ui.set({ activePageId: newPage, selection: [], inspectorTab: "page" });
    return newPage;
  }

  deletePage(pageId = this.state.activePageId) {
    if (!pageId || this.s.pageOrder.length <= 1) return;
    const index = this.s.pageOrder.indexOf(pageId);
    this.doc.deletePage(pageId);
    this.ui.set({ activePageId: this.s.pageOrder[Math.max(0, index - 1)] ?? this.s.pageOrder[0], selection: [] });
  }

  add(elements: Element[], options: { at?: Point; pageId?: Id; select?: boolean } = {}) {
    const pageId = options.pageId ?? this.state.activePageId ?? this.s.pageOrder[0];
    if (!pageId || !elements.length) return [];
    const union = unionRects(elements.map((el) => aabb(el)));
    if (!union) return [];
    const center = options.at ?? { x: this.s.meta.width / 2, y: this.s.meta.height / 2 };
    const dx = center.x - (union.x + union.w / 2);
    const dy = center.y - (union.y + union.h / 2);
    const placed = elements.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy }) as Element);
    this.doc.undo.stopCapturing();
    this.doc.addElements(pageId, placed);
    if (options.select !== false) this.ui.set({ selection: placed.map((el) => el.id), activePageId: pageId, cropId: null });
    return placed;
  }

  addText(at?: Point) {
    const page = this.currentPage();
    if (!page) return;
    const width = Math.min(this.s.meta.width * 0.68, mmToPx(160));
    const text = makeText({
      ...TEXT_PRESETS.body,
      text: "Double-click to edit",
      fontFamily: "Arial",
      fontSize: mmToPx(7.4),
      w: width,
      h: mmToPx(12),
      color: "#202124",
    });
    const added = this.add([text], { at });
    if (added[0]) this.ui.set({ editingTextId: added[0].id, tool: "select" });
  }

  addShape(kind: "rect" | "ellipse" | "triangle" = "rect", at?: Point) {
    const page = this.currentPage();
    if (!page) return;
    const size = Math.min(this.s.meta.width, this.s.meta.height) * 0.22;
    const shape = makeShape(kind, { w: size, h: kind === "rect" ? size * 0.65 : size, fill: { type: "solid", color: "#9C1C26" } });
    this.add([shape], { at });
  }

  addLine(at?: Point) {
    const page = this.currentPage();
    if (!page) return;
    const line = makeLine({ w: Math.min(this.s.meta.width * 0.38, mmToPx(90)), h: mmToPx(5), width: mmToPx(0.5), color: "#202124" });
    this.add([line], { at });
  }

  addImageFrame(at?: Point) {
    const frame = makeImage({
      w: mmToPx(60),
      h: mmToPx(40),
      name: "Photo frame",
      fit: "cover",
      crop: { x: 0, y: 0, w: 1, h: 1 },
      radius: mmToPx(2),
      border: { color: "#9C1C26", width: mmToPx(0.5), dash: "solid" },
    });
    return this.add([frame], { at });
  }

  addImageAsset(asset: Asset, at?: Point, index = 0, total = 1) {
    const frames = this.selected().filter((el): el is ImageElement => el.type === "image" && !el.assetId && !el.locked);
    if (frames.length) {
      this.replaceImage(frames[0].id, asset);
      return frames[0].id;
    }
    void this.doc.addAsset(asset).catch(() => this.toast("Image data could not be saved in browser storage. Free some storage space and try again."));
    const page = this.currentPage();
    if (!page) return null;
    const limitW = this.s.meta.width * 0.62;
    const limitH = this.s.meta.height * 0.62;
    const scale = Math.min(limitW / Math.max(1, asset.width), limitH / Math.max(1, asset.height), 1);
    const w = asset.width * scale;
    const h = asset.height * scale;
    const image = makeImage({
      assetId: asset.id,
      name: asset.name,
      w,
      h,
      fit: "contain",
      crop: { x: 0, y: 0, w: 1, h: 1 },
    });
    const spread = (index - (total - 1) / 2) * mmToPx(6);
    const point = at ? { x: at.x + spread, y: at.y + spread } : undefined;
    const placed = this.add([image], { at: point, select: false });
    if (!placed.length) return null;
    const id = placed[0].id;
    if (index === total - 1) this.ui.set({ selection: placed.map((el) => el.id), activePageId: this.state.activePageId });
    else this.ui.set({ selection: [...this.state.selection, id] });
    return id;
  }

  replaceImage(id: Id, asset: Asset) {
    const el = this.s.elements[id];
    if (!el || el.type !== "image") return;
    void this.doc.addAsset(asset).catch(() => this.toast("Image data could not be saved in browser storage. Free some storage space and try again."));
    const crop = coverCrop(asset.width, asset.height, el.w, el.h);
    this.doc.updateElement(id, { assetId: asset.id, name: asset.name, crop, fit: "cover" });
    this.ui.set({ selection: [id], cropId: null, inspectorTab: "page" });
  }

  fitSelectedImage(mode: "cover" | "contain") {
    const el = this.selected()[0];
    if (!el || el.type !== "image" || !el.assetId) return;
    const asset = this.doc.getAsset(el.assetId);
    if (!asset) return;
    this.doc.updateElement(el.id, {
      fit: mode,
      crop: mode === "cover" ? coverCrop(asset.width, asset.height, el.w, el.h) : { x: 0, y: 0, w: 1, h: 1 },
    });
  }

  update(id: Id, patch: Partial<Element>) {
    const element = this.s.elements[id];
    if (!element) return;
    const next = { ...element, ...patch } as Element;
    const finalPatch = { ...patch } as Partial<Element>;
    if (next.type === "text" && ("text" in patch || "fontSize" in patch || "fontFamily" in patch || "fontWeight" in patch || "lineHeight" in patch || "w" in patch)) {
      const layout = layoutText(next as TextElement, 0);
      finalPatch.h = Math.max(layout.height, (next as TextElement).fontSize * 1.2);
    }
    this.doc.updateElement(id, finalPatch);
  }

  updateSelected(patch: Partial<Element> | ((el: Element) => Partial<Element> | null)) {
    const updates: Record<Id, Partial<Element>> = {};
    for (const el of this.selected()) {
      const change = typeof patch === "function" ? patch(el) : patch;
      if (change) updates[el.id] = change;
    }
    this.doc.undo.stopCapturing();
    for (const [id, change] of Object.entries(updates)) this.update(id, change);
  }

  deleteSelected() {
    const ids = this.state.selection.filter((id) => !this.s.elements[id]?.locked);
    if (!ids.length) return;
    this.doc.deleteElements(ids);
    this.ui.set({ selection: [], editingTextId: null, cropId: null });
  }

  duplicateSelected(offset = mmToPx(4)) {
    const selected = this.selected().filter((el) => !el.locked);
    if (!selected.length) return;
    const pageId = this.s.elementPage[selected[0].id];
    const order = this.s.pages[pageId]?.elementIds ?? [];
    const copies = cloneElements(selected.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))).map((el) => ({
      ...el,
      x: el.x + offset,
      y: el.y + offset,
      locked: false,
    }) as Element);
    this.doc.undo.stopCapturing();
    this.doc.addElements(pageId, copies);
    this.ui.set({ selection: copies.map((el) => el.id), activePageId: pageId, cropId: null });
  }

  nudge(dx: number, dy: number) {
    this.doc.undo.stopCapturing();
    this.updateSelected((el) => el.locked ? null : { x: el.x + dx, y: el.y + dy });
  }

  reorder(mode: "front" | "back" | "forward" | "backward") {
    this.doc.reorder(this.state.selection, mode);
  }

  toggleLock(id?: Id) {
    const elements = id ? [this.s.elements[id]].filter((el): el is Element => !!el) : this.selected();
    if (!elements.length) return;
    const locked = !elements.every((el) => el.locked);
    this.doc.updateElements(Object.fromEntries(elements.map((el) => [el.id, { locked }])));
  }

  updateTitle(title: string) {
    this.doc.setMeta({ title: title.slice(0, 120) || "Untitled print design" });
  }

  updatePage(patch: Partial<Omit<Page, "id" | "elementIds">>) {
    const pageId = this.state.activePageId;
    if (pageId) this.doc.updatePage(pageId, patch);
  }

  setPageSize(widthMm: number, heightMm: number, formatId?: string) {
    const width = mmToPx(Math.max(20, Math.min(2000, widthMm)));
    const height = mmToPx(Math.max(20, Math.min(2000, heightMm)));
    this.doc.setMeta({ width, height, unit: "px", formatId });
  }

  alignToPage(axis: "horizontal" | "vertical") {
    const elements = this.selected().filter((el) => !el.locked);
    if (!elements.length) return;
    const b = unionRects(elements.map((el) => aabb(el)));
    if (!b) return;
    const dx = axis === "horizontal" ? this.s.meta.width / 2 - (b.x + b.w / 2) : 0;
    const dy = axis === "vertical" ? this.s.meta.height / 2 - (b.y + b.h / 2) : 0;
    this.doc.updateElements(Object.fromEntries(elements.map((el) => [el.id, { x: el.x + dx, y: el.y + dy }])));
  }

  undo() {
    this.ui.set({ cropId: null, editingTextId: null });
    this.doc.undo.undo();
  }

  redo() {
    this.doc.undo.redo();
  }

  undoAvailable() {
    return this.doc.undo.undoStack.length > 0;
  }

  redoAvailable() {
    return this.doc.undo.redoStack.length > 0;
  }

  toast(text: string) {
    window.clearTimeout(this.toastTimer);
    this.ui.set({ toast: { text, id: Date.now() } });
    this.toastTimer = window.setTimeout(() => this.ui.set({ toast: null }), 2600);
  }

  currentPage() {
    return this.s.pages[this.state.activePageId ?? ""] ?? this.s.pages[this.s.pageOrder[0] ?? ""] ?? null;
  }

  dispose() {
    this.offDoc?.();
    window.clearTimeout(this.toastTimer);
    window.clearTimeout(this.saveTimer);
  }
}

export function coverCrop(iw: number, ih: number, w: number, h: number) {
  const imageRatio = iw / ih;
  const boxRatio = w / h;
  if (imageRatio > boxRatio) {
    const cropWidth = boxRatio / imageRatio;
    return { x: (1 - cropWidth) / 2, y: 0, w: cropWidth, h: 1 };
  }
  const cropHeight = imageRatio / boxRatio;
  return { x: 0, y: (1 - cropHeight) / 2, w: 1, h: cropHeight };
}

export function describeElement(el: Element): string {
  if (el.name) return el.name;
  if (el.type === "text") return el.text.replace(/\s+/g, " ").trim().slice(0, 64) || "Text";
  if (el.type === "image") return el.assetId ? "Photo" : "Photo frame";
  if (el.type === "shape") return el.shape[0].toUpperCase() + el.shape.slice(1);
  if (el.type === "line") return "Line";
  return el.type[0].toUpperCase() + el.type.slice(1);
}
