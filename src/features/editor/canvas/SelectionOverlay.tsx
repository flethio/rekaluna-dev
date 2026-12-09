import type { CSSProperties, PointerEvent } from "react";
import type { Element, Id } from "../doc/types";
import { aabb, center, rotatePoint, unionRects, type Point } from "../lib/geom";
import { collectTargets, snapBox } from "./snap";
import { groupResizeBox, handlesFor, resizeElement, rotationFor, scaleGroup, type Handle } from "./transform";
import { startDrag } from "../engine/interaction";
import { useEditor, useDoc, useUI } from "../engine/context";
import { Icon } from "../../../lib/icons";

const HANDLE_LABELS: Record<Handle, string> = {
  nw: "Resize top left", n: "Resize top", ne: "Resize top right", e: "Resize right",
  se: "Resize bottom right", s: "Resize bottom", sw: "Resize bottom left", w: "Resize left",
};

export function SelectionOverlay({ pageId, zoom, toLocal }: { pageId: Id; zoom: number; toLocal: (x: number, y: number) => Point }) {
  const editor = useEditor();
  const selection = useUI((state) => state.selection);
  const selected = useDoc((snapshot) => selection.filter((id) => !!snapshot.elements[id] && snapshot.elementPage[id] === pageId).map((id) => snapshot.elements[id]));
  if (!selected.length || editor.state.cropId) return null;
  const single = selected.length === 1 ? selected[0] : null;
  const bounds = single ? { x: single.x, y: single.y, w: single.w, h: single.h } : unionRects(selected.map((element) => aabb(element)))!;
  const rotation = single?.rotation ?? 0;
  const locked = selected.some((element) => element.locked);
  const handles = locked ? [] : handlesFor(single, !single);
  const style: CSSProperties = {
    left: bounds.x * zoom,
    top: bounds.y * zoom,
    width: bounds.w * zoom,
    height: bounds.h * zoom,
    transform: rotation ? `rotate(${rotation}deg)` : undefined,
  };

  const beginResize = (handle: Handle, event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (locked) return;
    editor.doc.undo.stopCapturing();
    const starts = selected.map((element) => structuredClone(element));
    const from = unionRects(starts.map((element) => aabb(element)))!;
    const page = editor.s.pages[pageId];
    const others = page.elementIds.filter((id) => !selection.includes(id)).map((id) => editor.s.elements[id]).filter((el): el is Element => !!el);
    const targets = collectTargets(pageId, { w: editor.s.meta.width, h: editor.s.meta.height }, others);
    startDrag(event, (moveEvent) => {
      let pointer = toLocal(moveEvent.clientX, moveEvent.clientY);
      if (editor.state.snap && (!single || !single.rotation)) {
        const snapped = snapBox({ x: pointer.x, y: pointer.y, w: 0, h: 0 }, targets, 6 / zoom);
        pointer = { x: pointer.x + snapped.dx, y: pointer.y + snapped.dy };
        editor.ui.set({ guides: snapped.guides });
      }
      if (single) {
        editor.doc.updateElement(single.id, resizeElement(starts[0], handle, pointer, {
          shift: moveEvent.shiftKey,
          alt: moveEvent.altKey,
          assetSize: single.type === "image" ? editor.doc.getAsset(single.assetId) : undefined,
        }));
      } else {
        const to = groupResizeBox(from, handle, pointer, moveEvent.altKey);
        editor.doc.updateElements(scaleGroup(starts, from, to));
      }
      editor.ui.set({ dragging: true });
    }, () => {
      editor.ui.set({ guides: [], dragging: false });
    }, 0);
  };

  const beginRotate = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (locked) return;
    editor.doc.undo.stopCapturing();
    const starts = selected.map((element) => structuredClone(element));
    const startPointer = toLocal(event.clientX, event.clientY);
    const groupCenter = center(bounds);
    startDrag(event, (moveEvent) => {
      const pointer = toLocal(moveEvent.clientX, moveEvent.clientY);
      if (single) {
        editor.doc.updateElement(single.id, { rotation: rotationFor(starts[0], pointer, startPointer, moveEvent.shiftKey) });
      } else {
        const a0 = Math.atan2(startPointer.y - groupCenter.y, startPointer.x - groupCenter.x);
        const a1 = Math.atan2(pointer.y - groupCenter.y, pointer.x - groupCenter.x);
        let delta = ((a1 - a0) * 180) / Math.PI;
        if (moveEvent.shiftKey) delta = Math.round(delta / 15) * 15;
        const changes: Record<Id, Partial<Element>> = {};
        for (const element of starts) {
          const elementCenter = center(element);
          const nextCenter = rotatePoint(elementCenter, groupCenter, delta);
          changes[element.id] = {
            x: nextCenter.x - element.w / 2,
            y: nextCenter.y - element.h / 2,
            rotation: ((element.rotation + delta) % 360 + 360) % 360,
          };
        }
        editor.doc.updateElements(changes);
      }
      editor.ui.set({ dragging: true });
    }, () => editor.ui.set({ dragging: false }), 0);
  };

  return (
    <div className="editor-selection-box" style={style} data-editor-overlay aria-label={`${selected.length} selected`}>
      <span className="editor-selection-size">{selected.length > 1 ? `${selected.length} selected` : `${Math.round(bounds.w / zoom)} × ${Math.round(bounds.h / zoom)} px`}</span>
      {!locked ? <button className="editor-rotate-handle" type="button" title="Rotate object" aria-label="Rotate object" onPointerDown={beginRotate}><Icon name="rotate" /></button> : null}
      {handles.map((handle) => (
        <button key={handle} type="button" className={`editor-resize-handle handle-${handle}`} title={HANDLE_LABELS[handle]} aria-label={HANDLE_LABELS[handle]} onPointerDown={(event) => beginResize(handle, event)} />
      ))}
    </div>
  );
}
