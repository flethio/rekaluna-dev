import { useRef, type PointerEvent, type MouseEvent, type DragEvent } from "react";
import type { Element, Id, ImageElement } from "../doc/types";
import { aabb, rectsIntersect, rotatePoint, unionRects, type Point, type Rect } from "../lib/geom";
import { useEditor, useDoc, useUI } from "../engine/context";
import { startDrag } from "../engine/interaction";
import { PageView } from "../render/PageView";
import { RenderContext } from "../render/RenderContext";
import { SelectionOverlay } from "./SelectionOverlay";
import { CropOverlay } from "./CropOverlay";
import { TextInputOverlay } from "./TextInputOverlay";
import { lineFromEnds } from "./transform";
import { collectTargets, snapBox } from "./snap";
import { makeLine, makeShape } from "../doc/factory";
import { mmToPx } from "../print/units";
import { assetFromFile, importImageFiles } from "../io/import";

export function PageStage({ pageId, zoom }: { pageId: Id; zoom: number }) {
  const editor = useEditor();
  const stageRef = useRef<HTMLDivElement>(null);
  const page = useDoc((snapshot) => snapshot.pages[pageId]);
  const elements = useDoc((snapshot) => snapshot.elements);
  const size = useDoc((snapshot) => ({ width: snapshot.meta.width, height: snapshot.meta.height }));
  const tool = useUI((state) => state.tool);
  const cropId = useUI((state) => state.cropId);
  const editingTextId = useUI((state) => state.editingTextId);
  const guides = useUI((state) => state.guides);
  const marquee = useUI((state) => state.marquee);
  const hiddenIds = editingTextId ? new Set([editingTextId]) : undefined;
  if (!page) return null;

  const toLocal = (clientX: number, clientY: number): Point => {
    const rect = stageRef.current?.getBoundingClientRect();
    return rect ? { x: (clientX - rect.left) / zoom, y: (clientY - rect.top) / zoom } : { x: 0, y: 0 };
  };

  const startCreation = (event: PointerEvent<HTMLDivElement>, point: Point) => {
    event.preventDefault();
    const kind = tool;
    const base = kind === "line"
      ? makeLine({ x: point.x, y: point.y - mmToPx(1), w: 1, h: mmToPx(2), width: mmToPx(0.5), color: "#202124" })
      : makeShape(kind === "ellipse" ? "ellipse" : "rect", {
          x: point.x,
          y: point.y,
          w: 1,
          h: 1,
          fill: { type: "solid", color: "#9C1C26" },
          stroke: { color: "#76151D", width: mmToPx(0.25), dash: "solid" },
        });
    editor.doc.undo.stopCapturing();
    editor.doc.addElement(pageId, base);
    editor.ui.set({ selection: [base.id], activePageId: pageId, editingTextId: null, cropId: null });
    startDrag(event, (moveEvent) => {
      const next = toLocal(moveEvent.clientX, moveEvent.clientY);
      if (base.type === "line") {
        editor.doc.updateElement(base.id, lineFromEnds(base, point, next, moveEvent.shiftKey));
      } else {
        let dx = next.x - point.x;
        let dy = next.y - point.y;
        if (moveEvent.shiftKey) {
          const length = Math.max(Math.abs(dx), Math.abs(dy));
          dx = Math.sign(dx || 1) * length;
          dy = Math.sign(dy || 1) * length;
        }
        const x = moveEvent.altKey ? point.x - Math.abs(dx) : Math.min(point.x, point.x + dx);
        const y = moveEvent.altKey ? point.y - Math.abs(dy) : Math.min(point.y, point.y + dy);
        const width = Math.max(1, Math.abs(dx) * (moveEvent.altKey ? 2 : 1));
        const height = Math.max(1, Math.abs(dy) * (moveEvent.altKey ? 2 : 1));
        editor.doc.updateElement(base.id, { x, y, w: width, h: height });
      }
      editor.ui.set({ dragging: true });
    }, (_moveEvent, moved) => {
      editor.ui.set({ dragging: false, tool: "select" });
      if (!moved) {
        if (base.type === "line") {
          editor.doc.updateElement(base.id, { x: point.x - mmToPx(35), y: point.y - mmToPx(1), w: mmToPx(70), h: mmToPx(2), rotation: 0 });
        } else {
          const width = mmToPx(kind === "ellipse" ? 34 : 48);
          const height = mmToPx(kind === "ellipse" ? 34 : 30);
          editor.doc.updateElement(base.id, { x: point.x - width / 2, y: point.y - height / 2, w: width, h: height });
        }
      }
    }, 0);
  };

  const beginMove = (event: PointerEvent<HTMLDivElement>, clickedId: Id) => {
    if (editor.s.elements[clickedId]?.locked) return;
    const ids = editor.state.selection.filter((id) => !editor.s.elements[id]?.locked);
    const starts = ids.map((id) => editor.s.elements[id]).filter((el): el is Element => !!el).map((el) => structuredClone(el));
    if (!starts.length) return;
    const pageOrder = editor.s.pages[pageId].elementIds;
    const others = pageOrder.filter((id) => !ids.includes(id)).map((id) => editor.s.elements[id]).filter((el): el is Element => !!el);
    const targets = editor.state.snap ? collectTargets(pageId, { w: size.width, h: size.height }, others) : null;
    const startBox = unionRects(starts.map((el) => aabb(el)))!;
    const point = toLocal(event.clientX, event.clientY);
    editor.doc.undo.stopCapturing();
    startDrag(event, (moveEvent) => {
      const next = toLocal(moveEvent.clientX, moveEvent.clientY);
      let dx = next.x - point.x;
      let dy = next.y - point.y;
      if (moveEvent.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0;
      }
      let guidesOut: typeof editor.state.guides = [];
      if (targets && !moveEvent.altKey && !moveEvent.ctrlKey && !moveEvent.metaKey) {
        const snap = snapBox({ ...startBox, x: startBox.x + dx, y: startBox.y + dy }, targets, 6 / zoom, { x: !moveEvent.shiftKey || dx !== 0, y: !moveEvent.shiftKey || dy !== 0 });
        dx += snap.dx;
        dy += snap.dy;
        guidesOut = snap.guides;
      }
      editor.doc.updateElements(Object.fromEntries(starts.map((el) => [el.id, { x: el.x + dx, y: el.y + dy }])));
      editor.ui.set({ guides: guidesOut, dragging: true });
    }, (_moveEvent, moved) => {
      editor.ui.set({ guides: [], dragging: false });
      if (!moved && editor.s.elements[clickedId]?.type === "text") editor.ui.set({ editingTextId: clickedId });
    }, event.pointerType === "touch" ? 9 : 3);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("[data-editor-overlay]")) return;
    if (tool === "hand") return;
    const point = toLocal(event.clientX, event.clientY);
    if (tool === "text") {
      event.preventDefault();
      editor.setActivePage(pageId);
      editor.addText(point);
      return;
    }
    if (tool === "rect" || tool === "ellipse" || tool === "line") {
      editor.setActivePage(pageId);
      startCreation(event, point);
      return;
    }
    if (cropId) {
      editor.ui.set({ cropId: null });
      return;
    }
    const target = event.target as HTMLElement;
    const hit = target.closest("[data-id]")?.getAttribute("data-id") ?? null;
    const hitId = hit && editor.s.elementPage[hit] === pageId ? hit : null;
    editor.setActivePage(pageId);
    if (hitId) {
      if (event.shiftKey) {
        editor.select([hitId], { additive: true });
        return;
      }
      const alreadySelected = editor.state.selection.includes(hitId);
      if (!alreadySelected) editor.select([hitId]);
      if (event.pointerType === "touch" && !alreadySelected) return;
      beginMove(event, hitId);
      return;
    }

    const baseSelection = event.shiftKey ? editor.state.selection : [];
    if (!event.shiftKey) editor.clearSelection();
    let last: Rect = { x: point.x, y: point.y, w: 0, h: 0 };
    startDrag(event, (moveEvent) => {
      const next = toLocal(moveEvent.clientX, moveEvent.clientY);
      last = { x: Math.min(point.x, next.x), y: Math.min(point.y, next.y), w: Math.abs(next.x - point.x), h: Math.abs(next.y - point.y) };
      editor.ui.set({ marquee: last, dragging: true });
    }, (_moveEvent, moved) => {
      editor.ui.set({ marquee: null, dragging: false });
      if (!moved) return;
      const pageOrder = editor.s.pages[pageId].elementIds;
      const hits = pageOrder.filter((id) => {
        const el = editor.s.elements[id];
        return el && !el.locked && !el.hidden && rectsIntersect(last, aabb(el));
      });
      const next = [...new Set([...baseSelection, ...hits])];
      editor.ui.set({ selection: next, activePageId: pageId });
    }, event.pointerType === "touch" ? 8 : 3);
  };

  const onDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    const id = (event.target as HTMLElement).closest("[data-id]")?.getAttribute("data-id");
    if (!id || editor.s.elementPage[id] !== pageId) return;
    const element = editor.s.elements[id];
    if (!element || element.locked) return;
    if (element.type === "text") editor.ui.set({ selection: [id], editingTextId: id, cropId: null });
    if (element.type === "image" && element.assetId) editor.ui.set({ selection: [id], editingTextId: null, cropId: id });
  };

  const onCropPointerDown = (event: PointerEvent<HTMLDivElement>, element: ImageElement) => {
    event.preventDefault();
    event.stopPropagation();
    editor.doc.undo.stopCapturing();
    const start = { x: event.clientX, y: event.clientY, crop: { ...element.crop } };
    const imageWidth = element.w / start.crop.w;
    const imageHeight = element.h / start.crop.h;
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
    startDrag(event, (moveEvent) => {
      const delta = rotatePoint({ x: (moveEvent.clientX - start.x) / zoom, y: (moveEvent.clientY - start.y) / zoom }, { x: 0, y: 0 }, -element.rotation);
      const dx = delta.x;
      const dy = delta.y;
      editor.doc.updateElement(element.id, {
        crop: {
          ...start.crop,
          x: clamp(start.crop.x - dx / imageWidth, 0, 1 - start.crop.w),
          y: clamp(start.crop.y - dy / imageHeight, 0, 1 - start.crop.h),
        },
      });
      editor.ui.set({ dragging: true });
    }, () => editor.ui.set({ dragging: false }), 0);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files ?? []);
    if (!files.length) return;
    const point = toLocal(event.clientX, event.clientY);
    const targetId = (event.target as HTMLElement).closest("[data-id]")?.getAttribute("data-id");
    const target = targetId ? editor.s.elements[targetId] : undefined;
    if (target?.type === "image" && files.length === 1) {
      editor.ui.set({ selection: [target.id], activePageId: pageId });
      void assetFromFile(files[0]).then((asset) => {
        if (target.assetId) editor.replaceImage(target.id, asset);
        else editor.addImageAsset(asset, point);
      }).catch((error: unknown) => editor.toast(error instanceof Error ? error.message : "Could not open this image."));
      return;
    }
    void importImageFiles(editor, files, point);
  };

  const activeImage = cropId ? elements[cropId] : undefined;
  const activeText = editingTextId ? elements[editingTextId] : undefined;
  const safe = mmToPx(page.print?.safeMarginMm ?? 0) * zoom;
  const pageEnv = {
    assetUrl: (id: string | null | undefined) => editor.doc.assetUrl(id),
    assetSize: (id: string | null | undefined) => {
      const asset = editor.doc.getAsset(id);
      return asset ? { width: asset.width, height: asset.height } : undefined;
    },
    fontsVersion: 0,
    mode: "edit" as const,
    hiddenIds,
  };

  return (
    <div
      ref={stageRef}
      className={`editor-page-stage ${tool === "hand" ? "is-hand" : ""}`}
      style={{ width: size.width * zoom, height: size.height * zoom, touchAction: "none" }}
      data-page-id={pageId}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <RenderContext.Provider value={pageEnv}>
        <PageView page={page} elements={elements} width={size.width} height={size.height} displayWidth="100%" displayHeight="100%" className="editor-page-svg" />
      </RenderContext.Provider>
      {safe > 0 ? <div className="editor-safe-area" style={{ inset: safe }} aria-hidden="true" /> : null}
      {guides.map((guide, index) => (
        <div key={`${guide.axis}-${guide.pos}-${index}`} className="editor-smart-guide" style={guide.axis === "x"
          ? { left: guide.pos * zoom, top: Math.min(guide.from, guide.to) * zoom, height: Math.abs(guide.to - guide.from) * zoom }
          : { top: guide.pos * zoom, left: Math.min(guide.from, guide.to) * zoom, width: Math.abs(guide.to - guide.from) * zoom }} />
      ))}
      {marquee ? <div className="editor-marquee" style={{ left: marquee.x * zoom, top: marquee.y * zoom, width: marquee.w * zoom, height: marquee.h * zoom }} /> : null}
      <SelectionOverlay pageId={pageId} zoom={zoom} toLocal={toLocal} />
      {activeImage?.type === "image" ? <CropOverlay image={activeImage} zoom={zoom} onPointerDown={(event) => onCropPointerDown(event, activeImage)} /> : null}
      {activeText?.type === "text" ? <TextInputOverlay element={activeText} zoom={zoom} /> : null}
    </div>
  );
}
