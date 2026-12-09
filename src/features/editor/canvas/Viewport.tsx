import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useEditor, useDoc, useUI } from "../engine/context";
import { PageStage } from "./PageStage";

const MIN_ZOOM = 0.08;
const MAX_ZOOM = 5;
const clampZoom = (value: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));

export function Viewport() {
  const editor = useEditor();
  const pageId = useUI((state) => state.activePageId);
  const zoom = useUI((state) => state.zoom);
  const autoFit = useUI((state) => state.autoFit);
  const tool = useUI((state) => state.tool);
  const size = useDoc((snapshot) => ({ width: snapshot.meta.width, height: snapshot.meta.height }));
  const ref = useRef<HTMLDivElement>(null);
  const spaceDown = useRef(false);
  const [panning, setPanning] = useState(false);

  const fit = useCallback(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const horizontalPadding = viewport.clientWidth < 600 ? 32 : 112;
    const verticalPadding = viewport.clientHeight < 520 ? 36 : 96;
    const next = Math.min((viewport.clientWidth - horizontalPadding) / size.width, (viewport.clientHeight - verticalPadding) / size.height, 1.7);
    editor.ui.set({ zoom: clampZoom(next), autoFit: true });
  }, [editor, size.width, size.height]);

  useLayoutEffect(() => {
    if (!autoFit) return;
    fit();
    const viewport = ref.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => { if (editor.state.autoFit) fit(); });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [autoFit, fit, editor]);

  useEffect(() => {
    const onFit = () => { editor.ui.set({ autoFit: true }); fit(); };
    window.addEventListener("rekaluna:editor-fit", onFit);
    return () => window.removeEventListener("rekaluna:editor-fit", onFit);
  }, [editor, fit]);

  useEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const before = editor.state.zoom;
      const after = clampZoom(before * Math.exp(-Math.max(-40, Math.min(40, event.deltaY)) * 0.006));
      const rect = viewport.getBoundingClientRect();
      const x = event.clientX - rect.left + viewport.scrollLeft;
      const y = event.clientY - rect.top + viewport.scrollTop;
      editor.ui.set({ zoom: after, autoFit: false });
      requestAnimationFrame(() => {
        viewport.scrollLeft = x * (after / before) - (event.clientX - rect.left);
        viewport.scrollTop = y * (after / before) - (event.clientY - rect.top);
      });
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [editor]);

  useEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    let start: { distance: number; zoom: number; x: number; y: number; scrollLeft: number; scrollTop: number } | null = null;
    const midpoint = (touches: TouchList) => ({ x: (touches[0].clientX + touches[1].clientX) / 2, y: (touches[0].clientY + touches[1].clientY) / 2 });
    const distance = (touches: TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      const rect = viewport.getBoundingClientRect();
      const mid = midpoint(event.touches);
      start = {
        distance: distance(event.touches),
        zoom: editor.state.zoom,
        x: mid.x - rect.left,
        y: mid.y - rect.top,
        scrollLeft: viewport.scrollLeft,
        scrollTop: viewport.scrollTop,
      };
    };
    const onMove = (event: TouchEvent) => {
      if (!start || event.touches.length !== 2) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const mid = midpoint(event.touches);
      const x = mid.x - rect.left;
      const y = mid.y - rect.top;
      const next = clampZoom(start.zoom * distance(event.touches) / Math.max(1, start.distance));
      const factor = next / start.zoom;
      editor.ui.set({ zoom: next, autoFit: false });
      viewport.scrollLeft = (start.scrollLeft + start.x) * factor - x;
      viewport.scrollTop = (start.scrollTop + start.y) * factor - y;
    };
    const onEnd = (event: TouchEvent) => { if (event.touches.length < 2) start = null; };
    viewport.addEventListener("touchstart", onStart, { passive: true });
    viewport.addEventListener("touchmove", onMove, { passive: false });
    viewport.addEventListener("touchend", onEnd);
    viewport.addEventListener("touchcancel", onEnd);
    return () => {
      viewport.removeEventListener("touchstart", onStart);
      viewport.removeEventListener("touchmove", onMove);
      viewport.removeEventListener("touchend", onEnd);
      viewport.removeEventListener("touchcancel", onEnd);
    };
  }, [editor]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.code === "Space" && !target?.closest("input,textarea,select,[contenteditable=true]")) {
        spaceDown.current = true;
        event.preventDefault();
      }
    };
    const up = (event: KeyboardEvent) => { if (event.code === "Space") spaceDown.current = false; };
    const blur = () => { spaceDown.current = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  const startPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!(spaceDown.current || tool === "hand" || event.button === 1)) return;
    event.preventDefault();
    event.stopPropagation();
    const viewport = ref.current;
    if (!viewport) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const startLeft = viewport.scrollLeft;
    const startTop = viewport.scrollTop;
    setPanning(true);
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      viewport.scrollLeft = startLeft - (moveEvent.clientX - startX);
      viewport.scrollTop = startTop - (moveEvent.clientY - startY);
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      setPanning(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onBackground = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget || (event.target as HTMLElement).classList.contains("editor-canvas-plane")) editor.clearSelection();
  };

  return (
    <div
      ref={ref}
      className={`editor-viewport ${panning ? "is-panning" : ""}`}
      onPointerDownCapture={startPan}
      onPointerDown={onBackground}
      tabIndex={-1}
      aria-label="Design canvas"
    >
      <div className="editor-canvas-plane">
        {pageId ? <PageStage pageId={pageId} zoom={zoom} /> : <div className="editor-empty-canvas" />}
      </div>
    </div>
  );
}
