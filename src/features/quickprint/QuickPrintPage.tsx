import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../lib/icons";
import { useStorage } from "../../lib/storage-hooks";
import { storage, uid } from "../../lib/storage";
import { useI18n } from "../../lib/i18n";
import { useToast } from "../../lib/toast";
import { useQueue, toJobObjects } from "../../lib/queue";
import { useToolShortcuts } from "../../lib/useToolShortcuts";
import { renderQuickPrintCanvas } from "../queue/jobRender";
import { canvasToJpegBytes, createImageLoader, downloadBytes } from "./photoSheetRender";
import { buildPdf } from "./photoSheetPdf";
import PresetBar from "../../components/PresetBar";
import PreflightPanel from "../../components/PreflightPanel";
import { quickPrintPreflight } from "../../lib/preflight";
import type { Preset } from "../../lib/presets";
import PhotoSheetBuilder from "./PhotoSheetBuilder";
import { usePageMotion, usePanelMotion } from "../../lib/motion";
import {
  EditorHistory,
  marqueeHits,
  normalizeZ,
  previewScaleFor,
  resizeBox,
  snapAxis,
  topZ,
  type ResizeHandle,
} from "./editorCore";
import { BottomSheet, ContextAction, HandleDot, MobileActionBar, NumberField, ZoomDock } from "./editorUi";

type PaperSize = "A4" | "F4" | "Letter" | "Legal";
type Orientation = "portrait" | "landscape";
type Margin = "none" | "small" | "normal" | "large";
type FrameShape = "square" | "rounded" | "circle";
type ImageFit = "cover" | "contain";

interface CanvasObject {
  id: string;
  kind: "image" | "frame";
  src: string | null;
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shape: FrameShape;
  lockAspect: boolean;
  fit: ImageFit;
  cropScale: number;
  cropX: number;
  cropY: number;
  zIndex: number;
}

interface DragState {
  id: string;
  pointerId: number;
  mode: "move" | "resize" | "crop" | "rotate";
  clientX: number;
  clientY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  cropX: number;
  cropY: number;
  rotation: number;
  startAngle: number;
  selectedIds: string[];
  initialObjects: CanvasObject[];
  initialSelection: string[];
  resizeHandle?: ResizeHandle;
}

interface MarqueeState {
  pointerId: number;
  startX: number;
  startY: number;
  additive: boolean;
}

type InspectorTab = "page" | "position" | "layers";
type MobileSheet = "page" | "position" | "layers" | null;

const PAPER_DIMS: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  F4: { w: 215, h: 330 },
  Letter: { w: 215.9, h: 279.4 },
  Legal: { w: 215.9, h: 355.6 },
};

const MARGINS: Record<Margin, number> = { none: 0, small: 5, normal: 10, large: 15 };

const PAPER_COLORS = [
  { value: "#FFFFFF", key: "white" },
  { value: "#F3EEE5", key: "warm" },
  { value: "#E7F1FA", key: "sky" },
  { value: "#E7F3E9", key: "mint" },
  { value: "#FCE9E8", key: "blush" },
  { value: "#F0EAF8", key: "lavender" },
  { value: "#DCE3EA", key: "slate" },
  { value: "#27313D", key: "charcoal" },
] as const;

const SHAPE_STYLE: Record<FrameShape, { borderRadius: string; clipPath: string }> = {
  square: { borderRadius: "0", clipPath: "none" },
  rounded: { borderRadius: "14%", clipPath: "inset(0 round 14%)" },
  circle: { borderRadius: "50%", clipPath: "circle(50% at 50% 50%)" },
};

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

export default function QuickPrintPage() {
  const { data, update } = useStorage();
  const { t } = useI18n();
  const prefs = data.settings.print;
  const setPrefs = (patch: Partial<typeof prefs>) =>
    update((d) => ({ ...d, settings: { ...d.settings, print: { ...d.settings.print, ...patch } } }));

  // ---- Objects + history (selection-aware, coalescing, reactive undo/redo) ----
  const [objects, setObjects] = useState<CanvasObject[]>([]);
  const objectsRef = useRef<CanvasObject[]>([]);
  const historyRef = useRef(new EditorHistory<CanvasObject[]>(60));
  const [histVersion, setHistVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectionRef = useRef<string[]>([]);
  selectionRef.current = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const photoSheetButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // AppShell mounts desktop and mobile routes; only the visible one opens a body portal.
    if (new URLSearchParams(window.location.search).get("tool") === "photo-sheet"
      && photoSheetButtonRef.current?.getClientRects().length) {
      setPhotoSheetOpen(true);
    }
  }, []);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("page");
  const [mobileSheet, setMobileSheet] = useState<MobileSheet>(null);
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const [selectionRect, setSelectionRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  // Crop mode belongs to one object; switching selection exits it predictably.
  const [cropTargetId, setCropTargetId] = useState<string | null>(null);
  const cropMode = cropTargetId !== null && cropTargetId === selectedId;
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; objectId: string | null } | null>(null);
  const [contextMenuPosition, setContextMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const clipboardRef = useRef<CanvasObject[]>([]);
  const [clipboardCount, setClipboardCount] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [precise, setPrecise] = useState(false);
  const [zoomMode, setZoomMode] = useState<"fit" | number>("fit");
  const [stageSize, setStageSize] = useState({ width: 640, height: 520 });
  const [fileTargetId, setFileTargetId] = useState<string | undefined>();
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  usePageMotion(pageRef, "quick-print", false);
  const inspectorRef = useRef<HTMLElement>(null);
  usePanelMotion(inspectorRef, inspectorTab, ".motion-tab-panel");
  const previewRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragDirtyRef = useRef(false);
  const marqueeRef = useRef<MarqueeState | null>(null);
  const panRef = useRef<{ pointerId: number; startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const spaceRef = useRef(false);

  const paper = PAPER_DIMS[prefs.paper as PaperSize] ?? PAPER_DIMS.A4;
  // The editing canvas follows the selected orientation. Landscape is rotated
  // onto a portrait physical page only when the print document is generated.
  const paperWidth = prefs.orientation === "portrait" ? paper.w : paper.h;
  const paperHeight = prefs.orientation === "portrait" ? paper.h : paper.w;
  const printPaperWidth = paper.w;
  const printPaperHeight = paper.h;
  const margin = MARGINS[prefs.margin as Margin] ?? MARGINS.normal;
  const paperBackground = /^#[\da-f]{6}$/i.test(prefs.background ?? "") ? prefs.background : "#FFFFFF";
  const innerWidth = Math.max(10, paperWidth - margin * 2);
  const innerHeight = Math.max(10, paperHeight - margin * 2);
  const selected = objects.find((item) => item.id === selectedId) ?? null;
  const selectedCount = selectionRef.current.length;
  const contextObject = contextMenu?.objectId ? objects.find((item) => item.id === contextMenu.objectId) ?? null : null;
  const objectCount = objects.length;
  const sortedObjects = useMemo(() => [...objects].sort((a, b) => b.zIndex - a.zIndex), [objects]);
  const canUndo = histVersion >= 0 && historyRef.current.canUndo;
  const canRedo = histVersion >= 0 && historyRef.current.canRedo;

  // ---- Preview scale: "fit" or a fraction of true print size ----
  const previewScale = useMemo(
    () => previewScaleFor(zoomMode, stageSize, { width: paperWidth, height: paperHeight }, isMobile ? 24 : 56),
    [zoomMode, stageSize, paperWidth, paperHeight, isMobile],
  );

  useEffect(() => {
    const measure = () => {
      const el = previewRef.current;
      if (!el) return;
      setStageSize({ width: el.clientWidth, height: el.clientHeight });
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" && previewRef.current
      ? new ResizeObserver(measure)
      : null;
    if (observer && previewRef.current) observer.observe(previewRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // ---- History primitives ----
  const replaceWithoutHistory = useCallback((next: CanvasObject[]) => {
    objectsRef.current = next;
    setObjects(next);
  }, []);

  const commit = useCallback((nextOrFn: CanvasObject[] | ((current: CanvasObject[]) => CanvasObject[]), key?: string) => {
    const current = objectsRef.current;
    const next = typeof nextOrFn === "function" ? nextOrFn(current) : nextOrFn;
    if (next === current) return;
    historyRef.current.push(current, selectionRef.current, key);
    setHistVersion((version) => version + 1);
    objectsRef.current = next;
    setObjects(next);
  }, []);

  const undo = useCallback(() => {
    const restored = historyRef.current.undo(objectsRef.current, selectionRef.current);
    if (!restored) return;
    setHistVersion((version) => version + 1);
    replaceWithoutHistory(restored.state);
    const nextIds = restored.selection.filter((id) => restored.state.some((item) => item.id === id));
    setSelectedIds(nextIds);
    setSelectedId(nextIds[nextIds.length - 1] ?? null);
    setCropTargetId(null);
  }, [replaceWithoutHistory]);

  const redo = useCallback(() => {
    const restored = historyRef.current.redo(objectsRef.current, selectionRef.current);
    if (!restored) return;
    setHistVersion((version) => version + 1);
    replaceWithoutHistory(restored.state);
    const nextIds = restored.selection.filter((id) => restored.state.some((item) => item.id === id));
    setSelectedIds(nextIds);
    setSelectedId(nextIds[nextIds.length - 1] ?? null);
    setCropTargetId(null);
  }, [replaceWithoutHistory]);

  const selectOnly = useCallback((id: string | null) => {
    setSelectedId(id);
    setSelectedIds(id ? [id] : []);
    if (id !== cropTargetId) setCropTargetId(null);
  }, [cropTargetId]);

  // ---- Importing images ----
  const addFrame = (shape: FrameShape = "square") => {
    const width = 62;
    const height = 62;
    const item: CanvasObject = {
      id: uid(), kind: "frame", src: null, name: t("frame"),
      naturalWidth: 0, naturalHeight: 0,
      x: clamp((paperWidth - width) / 2, margin, paperWidth - margin - width),
      y: clamp((paperHeight - height) / 2, margin, paperHeight - margin - height),
      width, height,
      rotation: 0, shape, lockAspect: false, fit: "cover", cropScale: 1, cropX: 50, cropY: 50,
      zIndex: topZ(objectsRef.current) + 1,
    };
    commit([...objectsRef.current, item]);
    selectOnly(item.id);
    setInspectorTab("position");
    if (isMobile) setMobileSheet("position");
  };

  const loadFiles = useCallback((files: File[], targetId?: string, dropPoint?: { x: number; y: number }) => {
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));
    if (files.length > imageFiles.length) {
      toast.push(t("unsupportedFile"), "error");
    }
    if (!imageFiles.length) return;

    const readOne = (file: File) =>
      new Promise<{ ok: true; file: File; src: string; width: number; height: number } | { ok: false; file: File }>((resolve) => {
        const reader = new FileReader();
        reader.onerror = () => resolve({ ok: false, file });
        reader.onload = () => {
          const src = String(reader.result);
          const image = new Image();
          image.onerror = () => resolve({ ok: false, file });
          image.onload = () => resolve({ ok: true, file, src, width: image.naturalWidth, height: image.naturalHeight });
          image.src = src;
        };
        reader.readAsDataURL(file);
      });

    void Promise.all(imageFiles.map(readOne)).then((results) => {
      const failures = results.filter((result) => !result.ok).length;
      if (failures > 0) toast.push(t("fileLoadFailed"), "error");
      const loaded = results.filter((result) => result.ok) as Array<{ ok: true; file: File; src: string; width: number; height: number }>;
      if (!loaded.length) return;

      const current = objectsRef.current;
      const frameTarget = targetId ? current.find((item) => item.id === targetId && item.kind === "frame" && !item.src) : undefined;
      let next = current;
      const added: CanvasObject[] = [];

      loaded.forEach((entry, index) => {
        const { file, src, width: naturalWidth, height: naturalHeight } = entry;
        if (frameTarget && index === 0) {
          next = next.map((item) => item.id === frameTarget.id
            ? {
              ...item, src, name: file.name || t("image"),
              naturalWidth, naturalHeight,
              lockAspect: true, fit: "cover" as ImageFit, cropScale: 1, cropX: 50, cropY: 50,
            }
            : item);
          added.push(frameTarget);
        } else {
          const size = clamp(Math.min(innerWidth * 0.52, innerHeight * 0.36), 28, 90);
          const aspect = naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : 1;
          const width = aspect >= 1 ? size : size * aspect;
          const height = aspect >= 1 ? size / aspect : size;
          const cascade = (current.length + added.length) % 7;
          const pointX = dropPoint ? dropPoint.x - width / 2 : margin + (innerWidth - width) / 2 + cascade * 3;
          const pointY = dropPoint ? dropPoint.y - height / 2 : margin + (innerHeight - height) / 2 + cascade * 3;
          const item: CanvasObject = {
            id: uid(), kind: "image", src, name: file.name || t("image"),
            naturalWidth, naturalHeight,
            x: clamp(pointX + index * 3, 0, paperWidth - width),
            y: clamp(pointY + index * 3, 0, paperHeight - height),
            width, height, rotation: 0, shape: "square", lockAspect: true,
            fit: "contain", cropScale: 1, cropX: 50, cropY: 50,
            zIndex: topZ(next) + 1 + added.length,
          };
          next = [...next, item];
          added.push(item);
        }
        storage.addRecent({
          kind: "print",
          label: file.name || "Pasted image",
          meta: naturalWidth + "×" + naturalHeight,
        });
      });

      // One history entry per import batch, not per file.
      commit(normalizeZ(next));
      const focus = added[added.length - 1];
      selectOnly(frameTarget ? frameTarget.id : focus?.id ?? null);
      setInspectorTab("position");
      if (isMobile) setMobileSheet("position");
    });
  }, [commit, innerHeight, innerWidth, isMobile, margin, paperHeight, paperWidth, selectOnly, t, toast]);

  // Internal clipboard paste is handled by the same paste event as system
  // images, so Ctrl+V never silently swallows one of the two.
  const pasteSelection = useCallback(() => {
    if (!clipboardRef.current.length) return;
    const current = objectsRef.current;
    const copies = clipboardRef.current.map((item, index) => ({
      ...item, id: uid(), name: item.name + " (" + t("copySuffix") + ")",
      x: clamp(item.x + 8, 0, paperWidth - item.width), y: clamp(item.y + 8, 0, paperHeight - item.height),
      zIndex: topZ(current) + index + 1,
    }));
    commit(normalizeZ([...current, ...copies]));
    setSelectedId(copies[copies.length - 1].id);
    setSelectedIds(copies.map((item) => item.id));
    setCropTargetId(null);
  }, [commit, paperHeight, paperWidth, t]);

  const handlePaste = useCallback((event: ClipboardEvent) => {
    if (photoSheetOpen) return;
    const active = document.activeElement;
    if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) return;
    const files: File[] = [];
    for (const item of Array.from(event.clipboardData?.items ?? [])) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) {
      event.preventDefault();
      loadFiles(files);
      return;
    }
    if (clipboardRef.current.length) {
      event.preventDefault();
      pasteSelection();
    }
  }, [clipboardRef, loadFiles, pasteSelection, photoSheetOpen]);

  useEffect(() => {
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [handlePaste]);

  // ---- Hit testing + drag start ----
  const getFrameAtClientPoint = useCallback((clientX: number, clientY: number, excludeId?: string) => {
    const rect = artboardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = (clientX - rect.left) / previewScale, y = (clientY - rect.top) / previewScale;
    return objectsRef.current.filter((item) => item.kind === "frame" && item.id !== excludeId
      && x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height)
      .sort((a, b) => b.zIndex - a.zIndex)[0] ?? null;
  }, [previewScale]);

  const startDrag = (
    event: ReactPointerEvent<HTMLElement>,
    item: CanvasObject,
    mode: "move" | "resize" | "rotate" = "move",
    resizeHandle: ResizeHandle = "se",
  ) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    if (mode === "move" && (event.ctrlKey || event.metaKey || event.shiftKey)) {
      event.preventDefault();
      const nextIds = event.shiftKey
        ? (selectedIds.includes(item.id) ? selectedIds : [...selectedIds, item.id])
        : (selectedIds.includes(item.id) ? selectedIds.filter((id) => id !== item.id) : [...selectedIds, item.id]);
      setSelectedIds(nextIds);
      setSelectedId(nextIds.includes(item.id) ? item.id : nextIds[nextIds.length - 1] ?? null);
      setInspectorTab("position");
      setCropTargetId(null);
      setContextMenu(null);
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const ids = selectedIds.includes(item.id) ? (selectedIds.length ? selectedIds : [item.id]) : [item.id];
    setSelectedId(item.id);
    setInspectorTab("position");
    if (!selectedIds.includes(item.id)) setSelectedIds([item.id]);
    if (cropTargetId && cropTargetId !== item.id) setCropTargetId(null);
    const boardRect = artboardRef.current?.getBoundingClientRect();
    const centerX = boardRect ? boardRect.left + (item.x + item.width / 2) * previewScale : event.clientX;
    const centerY = boardRect ? boardRect.top + (item.y + item.height / 2) * previewScale : event.clientY;
    dragRef.current = {
      id: item.id, pointerId: event.pointerId,
      mode: mode === "resize" ? "resize" : mode === "rotate" ? "rotate" : cropMode && item.src && cropTargetId === item.id ? "crop" : "move",
      clientX: event.clientX, clientY: event.clientY,
      x: item.x, y: item.y, width: item.width, height: item.height,
      cropX: item.cropX, cropY: item.cropY, rotation: item.rotation,
      startAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX),
      selectedIds: ids, initialObjects: objectsRef.current, initialSelection: [...selectionRef.current],
      resizeHandle,
    };
    dragDirtyRef.current = false;
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId && previewRef.current) {
      previewRef.current.scrollLeft = pan.scrollLeft - (event.clientX - pan.startX);
      previewRef.current.scrollTop = pan.scrollTop - (event.clientY - pan.startY);
      return;
    }
    const marquee = marqueeRef.current;
    if (marquee && marquee.pointerId === event.pointerId) {
      const rect = artboardRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = (event.clientX - rect.left) / previewScale;
      const y = (event.clientY - rect.top) / previewScale;
      setSelectionRect({
        x: Math.min(marquee.startX, x),
        y: Math.min(marquee.startY, y),
        width: Math.abs(x - marquee.startX),
        height: Math.abs(y - marquee.startY),
      });
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = (event.clientX - drag.clientX) / previewScale, dy = (event.clientY - drag.clientY) / previewScale;
    const current = objectsRef.current, item = current.find((object) => object.id === drag.id);
    if (!item) return;

    if (drag.mode === "resize") {
      const box = resizeBox(drag.resizeHandle ?? "se",
        { x: drag.x, y: drag.y, width: drag.width, height: drag.height, rotation: drag.rotation },
        dx, dy,
        { lockAspect: item.lockAspect, bounds: { width: paperWidth, height: paperHeight } },
      );
      dragDirtyRef.current = true;
      replaceWithoutHistory(current.map((object) => object.id === drag.id ? { ...object, ...box } : object));
      setGuides({ x: null, y: null });
      return;
    }
    if (drag.mode === "rotate") {
      const rect = artboardRef.current?.getBoundingClientRect();
      if (!rect) return;
      const centerX = rect.left + (drag.x + drag.width / 2) * previewScale;
      const centerY = rect.top + (drag.y + drag.height / 2) * previewScale;
      const currentAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX);
      const delta = (currentAngle - drag.startAngle) * (180 / Math.PI);
      const rotation = ((drag.rotation + delta) % 360 + 360) % 360;
      dragDirtyRef.current = true;
      replaceWithoutHistory(current.map((object) => object.id === drag.id ? { ...object, rotation } : object));
      setGuides({ x: null, y: null });
      setDropTargetId(null);
      return;
    }
    if (drag.mode === "crop") {
      const cropX = clamp(drag.cropX - dx / Math.max(8, drag.width) * 100, 0, 100);
      const cropY = clamp(drag.cropY - dy / Math.max(8, drag.height) * 100, 0, 100);
      dragDirtyRef.current = true;
      replaceWithoutHistory(current.map((object) => object.id === drag.id ? { ...object, cropX, cropY } : object));
      setGuides({ x: null, y: null });
      setDropTargetId(null);
      return;
    }
    if (drag.selectedIds.length > 1) {
      const moving = drag.initialObjects.filter((object) => drag.selectedIds.includes(object.id));
      const minX = Math.min(...moving.map((object) => object.x)), minY = Math.min(...moving.map((object) => object.y));
      const maxX = Math.max(...moving.map((object) => object.x + object.width)), maxY = Math.max(...moving.map((object) => object.y + object.height));
      const moveX = clamp(dx, -minX, paperWidth - maxX), moveY = clamp(dy, -minY, paperHeight - maxY);
      const byId = new Map<string, CanvasObject>(moving.map((object) => [object.id, object] as const));
      dragDirtyRef.current = true;
      replaceWithoutHistory(current.map((object) => {
        const original = byId.get(object.id);
        return original ? { ...object, x: original.x + moveX, y: original.y + moveY } : object;
      }));
      setGuides({ x: null, y: null });
      setDropTargetId(null);
      return;
    }
    let x = clamp(drag.x + dx, 0, paperWidth - item.width), y = clamp(drag.y + dy, 0, paperHeight - item.height);
    let guideX: number | null = null, guideY: number | null = null;
    if (snapEnabled) {
      const sx = snapAxis(x, item.width, "x", item.id, current, paperWidth);
      const sy = snapAxis(y, item.height, "y", item.id, current, paperHeight);
      x = sx.value; y = sy.value; guideX = sx.guide; guideY = sy.guide;
    }
    dragDirtyRef.current = true;
    replaceWithoutHistory(current.map((object) => object.id === drag.id ? { ...object, x, y } : object));
    setGuides({ x: guideX, y: guideY });
    const frame = item.src ? getFrameAtClientPoint(event.clientX, event.clientY, item.id) : null;
    setDropTargetId(frame?.id ?? null);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (panRef.current && panRef.current.pointerId === event.pointerId) {
      panRef.current = null;
      return;
    }
    if (event.type === "pointercancel") {
      marqueeRef.current = null;
      if (dragRef.current && dragDirtyRef.current) {
        // Restore pre-drag state on cancel.
        replaceWithoutHistory(dragRef.current.initialObjects);
      }
      dragRef.current = null;
      dragDirtyRef.current = false;
      setSelectionRect(null);
      setGuides({ x: null, y: null });
      setDropTargetId(null);
      return;
    }
    const marquee = marqueeRef.current;
    if (marquee && marquee.pointerId === event.pointerId) {
      const rect = artboardRef.current?.getBoundingClientRect();
      if (rect) {
        const endX = (event.clientX - rect.left) / previewScale;
        const endY = (event.clientY - rect.top) / previewScale;
        const x = Math.min(marquee.startX, endX);
        const y = Math.min(marquee.startY, endY);
        const width = Math.abs(endX - marquee.startX);
        const height = Math.abs(endY - marquee.startY);
        const hits = marqueeHits(objectsRef.current, { x, y, width, height });
        const nextIds = marquee.additive
          ? Array.from(new Set([...selectionRef.current, ...hits]))
          : hits;
        setSelectedIds(nextIds);
        setSelectedId(nextIds[nextIds.length - 1] ?? null);
        if (nextIds.length) setInspectorTab("position");
      }
      marqueeRef.current = null;
      setSelectionRect(null);
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    let finalObjects = objectsRef.current;
    const source = drag.initialObjects.find((object) => object.id === drag.id);
    const target = dropTargetId ? finalObjects.find((object) => object.id === dropTargetId && object.kind === "frame") : null;
    if (drag.mode === "move" && drag.selectedIds.length === 1 && source?.src && target && source.id !== target.id) {
      finalObjects = finalObjects.filter((object) => object.id !== source.id).map((object) => object.id === target.id
        ? { ...object, src: source.src, name: source.name, naturalWidth: source.naturalWidth, naturalHeight: source.naturalHeight, fit: "cover" as ImageFit, cropScale: 1, cropX: 50, cropY: 50 }
        : object);
      setSelectedId(target.id); setSelectedIds([target.id]);
      dragDirtyRef.current = true;
    }
    // One history entry per gesture — no serialization, no per-tick entries.
    if (dragDirtyRef.current) {
      historyRef.current.push(drag.initialObjects, drag.initialSelection);
      setHistVersion((version) => version + 1);
      objectsRef.current = finalObjects;
      setObjects(finalObjects);
    }
    dragRef.current = null;
    dragDirtyRef.current = false;
    setGuides({ x: null, y: null });
    setDropTargetId(null);
  };

  // ---- Object operations ----
  const selectedIdsOrOne = () => (selectedIds.length ? selectedIds : selectedId ? [selectedId] : []);

  const updateSelected = (patch: Partial<CanvasObject>, key?: string) => {
    const ids = selectedIdsOrOne();
    if (!ids.length) return;
    commit((current) => current.map((item) => ids.includes(item.id) ? { ...item, ...patch } : item), key);
  };

  const updateSelectedShape = (shape: FrameShape) => {
    const ids = selectedIdsOrOne();
    if (!ids.length) return;
    commit((current) => current.map((item) => {
      if (!ids.includes(item.id)) return item;
      // Only circles need a square box; other shapes keep their size.
      if (shape !== "circle") return { ...item, shape };
      const side = Math.min(item.width, item.height);
      const centerX = item.x + item.width / 2;
      const centerY = item.y + item.height / 2;
      return {
        ...item,
        shape,
        width: side,
        height: side,
        x: clamp(centerX - side / 2, 0, paperWidth - side),
        y: clamp(centerY - side / 2, 0, paperHeight - side),
      };
    }));
  };

  const duplicateSelected = () => {
    const ids = selectedIdsOrOne();
    const current = objectsRef.current, chosen = current.filter((item) => ids.includes(item.id));
    if (!chosen.length) return;
    const copies = chosen.map((item, index) => ({
      ...item, id: uid(), name: item.name + " (" + t("copySuffix") + ")",
      x: clamp(item.x + 8, 0, paperWidth - item.width), y: clamp(item.y + 8, 0, paperHeight - item.height),
      zIndex: topZ(current) + index + 1,
    }));
    commit(normalizeZ([...current, ...copies]));
    setSelectedId(copies[copies.length - 1].id);
    setSelectedIds(copies.map((item) => item.id));
    setCropTargetId(null);
  };

  const deleteSelected = () => {
    const ids = selectedIdsOrOne();
    if (!ids.length) return;
    commit(objectsRef.current.filter((item) => !ids.includes(item.id)));
    setSelectedId(null); setSelectedIds([]); setCropTargetId(null);
  };

  const copySelection = () => {
    const ids = selectedIdsOrOne();
    clipboardRef.current = objectsRef.current.filter((item) => ids.includes(item.id)).map((item) => ({ ...item }));
    setClipboardCount(clipboardRef.current.length);
  };

  const rotateSelected = () => {
    const ids = selectedIdsOrOne();
    const chosen = objectsRef.current.filter((item) => ids.includes(item.id));
    if (!chosen.length) return;
    if (chosen.length === 1) {
      updateSelected({ rotation: (chosen[0].rotation + 90) % 360 }, "rot:" + chosen[0].id);
      return;
    }
    const cx = (Math.min(...chosen.map((item) => item.x)) + Math.max(...chosen.map((item) => item.x + item.width))) / 2;
    const cy = (Math.min(...chosen.map((item) => item.y)) + Math.max(...chosen.map((item) => item.y + item.height))) / 2;
    commit((current) => current.map((item) => {
      if (!ids.includes(item.id)) return item;
      const ox = item.x + item.width / 2, oy = item.y + item.height / 2;
      return {
        ...item,
        x: clamp(cx - (oy - cy) - item.width / 2, 0, paperWidth - item.width),
        y: clamp(cy + (ox - cx) - item.height / 2, 0, paperHeight - item.height),
        rotation: (item.rotation + 90) % 360,
      };
    }));
  };

  const alignSelected = () => {
    const ids = selectedIdsOrOne();
    const chosen = objectsRef.current.filter((item) => ids.includes(item.id));
    if (!chosen.length) return;
    const minX = Math.min(...chosen.map((item) => item.x)), minY = Math.min(...chosen.map((item) => item.y));
    const maxX = Math.max(...chosen.map((item) => item.x + item.width)), maxY = Math.max(...chosen.map((item) => item.y + item.height));
    const dx = paperWidth / 2 - (minX + maxX) / 2, dy = paperHeight / 2 - (minY + maxY) / 2;
    commit((current) => current.map((item) => ids.includes(item.id)
      ? { ...item, x: clamp(item.x + dx, 0, paperWidth - item.width), y: clamp(item.y + dy, 0, paperHeight - item.height) }
      : item));
  };

  const changeOrientationMode = (orientation: Orientation) => {
    if (orientation === prefs.orientation) return;
    setPrefs({ orientation });
  };

  // ---- Queue, presets, preflight, export ----
  const { addJob } = useQueue();

  const addToQueue = () => {
    if (!objectCount) return;
    addJob({
      name: `${t("quickPrint")} · ${prefs.paper}`,
      source: {
        kind: "quick-print",
        config: {
          paper: prefs.paper as PaperSize,
          orientation: prefs.orientation,
          margin: MARGINS[prefs.margin as Margin] ?? 10,
          background: paperBackground,
        },
        objects: toJobObjects(objects),
      },
    });
    toast.push(t("addToQueue"), "success");
  };

  const applyPreset = (preset: Preset) => {
    if (preset.target !== "quick-print") return;
    const marginKey = (Object.entries(MARGINS) as Array<[Margin, number]>)
      .sort((a, b) => Math.abs(a[1] - preset.margin) - Math.abs(b[1] - preset.margin))[0][0];
    setPrefs({
      paper: preset.paper,
      orientation: preset.orientation,
      margin: marginKey,
      background: preset.background,
    });
    toast.push(t("presetApplied"), "success");
  };

  const saveCurrentPreset = () => ({
    target: "quick-print" as const,
    paper: prefs.paper as PaperSize,
    orientation: prefs.orientation,
    margin: MARGINS[prefs.margin as Margin] ?? 10,
    background: paperBackground,
  });

  const preflightIssues = useMemo(
    () => quickPrintPreflight(objects, { compWidthMm: paperWidth, compHeightMm: paperHeight }),
    [objects, paperWidth, paperHeight],
  );

  const savePdf = async () => {
    if (!objectCount) return;
    const loader = createImageLoader();
    try {
      const canvas = await renderQuickPrintCanvas(
        toJobObjects(objects),
        {
          paper: prefs.paper as PaperSize,
          orientation: prefs.orientation,
          margin: MARGINS[prefs.margin as Margin] ?? 10,
          background: paperBackground,
        },
        loader,
      );
      const jpeg = await canvasToJpegBytes(canvas);
      canvas.width = 0;
      canvas.height = 0;
      const bytes = buildPdf([{ jpeg, widthMm: printPaperWidth, heightMm: printPaperHeight }]);
      downloadBytes(bytes, "rekaluna-quick-print.pdf", "application/pdf");
      toast.push(t("pdfDownloaded"), "success");
      storage.addRecent({ kind: "print", label: t("qpTitle"), meta: t("downloadPdf") });
    } catch {
      toast.push(t("exportFailed"), "error");
    } finally {
      loader.clear();
    }
  };

  const printSheet = useCallback(async () => {
    const source = document.getElementById("print-area");
    if (!source || objectsRef.current.length === 0) return;

    const frame = document.createElement("iframe");
    frame.title = t("printSheet");
    frame.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:2147483647;";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    document.body.appendChild(frame);

    const printWindow = frame.contentWindow;
    const printDocument = frame.contentDocument;
    if (!printWindow || !printDocument) {
      frame.remove();
      return;
    }

    const printRoot = source.cloneNode(true) as HTMLElement;
    printRoot.querySelectorAll(".no-print").forEach((element) => element.remove());
    const landscapePrint = prefs.orientation === "landscape";
    printRoot.style.position = landscapePrint ? "absolute" : "relative";
    printRoot.style.left = landscapePrint ? "50%" : "0";
    printRoot.style.top = landscapePrint ? "50%" : "0";
    printRoot.style.display = "block";
    printRoot.style.width = `${paperWidth}mm`;
    printRoot.style.height = `${paperHeight}mm`;
    printRoot.style.margin = "0";
    printRoot.style.transform = landscapePrint ? "translate(-50%, -50%) rotate(90deg)" : "none";
    printRoot.style.transformOrigin = "center center";
    printRoot.style.boxShadow = "none";
    printRoot.style.overflow = "hidden";
    printRoot.style.backgroundColor = paperBackground;

    printRoot.querySelectorAll<HTMLElement>(".canvas-object").forEach((element) => {
      element.style.outline = "none";
      element.style.cursor = "default";
    });

    const printStyles = `
      @page { size: ${printPaperWidth}mm ${printPaperHeight}mm; margin: 0; }
      * { box-sizing: border-box; }
      html, body {
        width: ${printPaperWidth}mm;
        height: ${printPaperHeight}mm;
        margin: 0 !important;
        padding: 0 !important;
        background: ${paperBackground} !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body { display: block; overflow: hidden; }
      #print-area {
        position: ${landscapePrint ? "absolute" : "relative"} !important;
        left: ${landscapePrint ? "50%" : "0"} !important;
        top: ${landscapePrint ? "50%" : "0"} !important;
        display: block !important;
        width: ${paperWidth}mm !important;
        height: ${paperHeight}mm !important;
        margin: 0 !important;
        overflow: hidden !important;
        transform: ${landscapePrint ? "translate(-50%, -50%) rotate(90deg)" : "none"} !important;
        transform-origin: center center !important;
        box-shadow: none !important;
        background: ${paperBackground} !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      #print-area .canvas-object {
        position: absolute !important;
        display: block !important;
        outline: none !important;
        user-select: none !important;
      }
      #print-area .canvas-object > div:first-child {
        position: absolute !important;
        inset: 0 !important;
        overflow: hidden !important;
      }
      #print-area .canvas-object img {
        display: block !important;
        width: 100% !important;
        height: 100% !important;
      }
      #print-area .canvas-frame-placeholder {
        display: block !important;
        width: 100% !important;
        height: 100% !important;
        background: transparent !important;
      }
      #print-area .canvas-frame-placeholder svg,
      #print-area .canvas-frame-hint { display: none !important; }
    `;

    printDocument.open();
    printDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${t("printSheet")}</title><style>${printStyles}</style></head><body style="position:relative;width:${printPaperWidth}mm;height:${printPaperHeight}mm;margin:0;overflow:hidden">${printRoot.outerHTML}</body></html>`);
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
      if (printDocument.fonts?.ready) await printDocument.fonts.ready.catch(() => undefined);
    } catch {
      // Keep printing even if a browser cannot decode an image or wait for fonts.
    }

    const cleanup = () => {
      if (frame.isConnected) frame.remove();
    };
    const requestFrame = printWindow.requestAnimationFrame?.bind(printWindow);
    if (requestFrame) {
      await new Promise<void>((resolve) => requestFrame(() => requestFrame(() => resolve())));
    } else {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 80));
    }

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
  }, [paperBackground, paperHeight, paperWidth, prefs.orientation, printPaperHeight, printPaperWidth, t]);

  useToolShortcuts({
    onPrint: () => { if (objectCount && !photoSheetOpen) void printSheet(); },
    onSave: () => { if (!photoSheetOpen) void savePdf(); },
    onUndo: () => { if (!photoSheetOpen) undo(); },
    onRedo: () => { if (!photoSheetOpen) redo(); },
    enabled: true,
  });

  useEffect(() => {
    const onPrintRequest = () => { void printSheet(); };
    window.addEventListener("rekaluna:print-sheet", onPrintRequest);
    return () => window.removeEventListener("rekaluna:print-sheet", onPrintRequest);
  }, [printSheet]);

  // ---- Layers ----
  const reorderLayers = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ordered = [...objectsRef.current].sort((a, b) => a.zIndex - b.zIndex);
    const from = ordered.findIndex((item) => item.id === sourceId);
    const to = ordered.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [moving] = ordered.splice(from, 1);
    ordered.splice(to, 0, moving);
    commit(ordered.map((item, index) => ({ ...item, zIndex: index + 1 })), "layers");
  };

  const changeLayer = (direction: -1 | 1) => {
    const ids = selectedIdsOrOne();
    if (ids.length !== 1) return;
    const current = [...objectsRef.current].sort((a, b) => a.zIndex - b.zIndex);
    const index = current.findIndex((item) => item.id === ids[0]);
    const nextIndex = clamp(index + direction, 0, current.length - 1);
    if (index === nextIndex) return;
    const swap = current[index];
    current[index] = current[nextIndex];
    current[nextIndex] = swap;
    commit(current.map((item, i) => ({ ...item, zIndex: i + 1 })), "layers");
  };

  const bringToFront = () => {
    const ids = selectedIdsOrOne();
    if (!ids.length) return;
    const all = [...objectsRef.current].sort((a, b) => a.zIndex - b.zIndex);
    const moving = all.filter((item) => ids.includes(item.id)), rest = all.filter((item) => !ids.includes(item.id));
    commit([...rest, ...moving].map((item, index) => ({ ...item, zIndex: index + 1 })), "layers");
  };

  const sendToBack = () => {
    const ids = selectedIdsOrOne();
    if (!ids.length) return;
    const all = [...objectsRef.current].sort((a, b) => a.zIndex - b.zIndex);
    const moving = all.filter((item) => ids.includes(item.id)), rest = all.filter((item) => !ids.includes(item.id));
    commit([...moving, ...rest].map((item, index) => ({ ...item, zIndex: index + 1 })), "layers");
  };

  // ---- Context menu ----
  const runContextAction = (action: string) => {
    const target = contextMenu?.objectId ? objectsRef.current.find((item) => item.id === contextMenu.objectId) : null;
    setContextMenu(null);
    switch (action) {
      case "select-all":
        setSelectedIds(objectsRef.current.map((item) => item.id));
        setSelectedId(objectsRef.current[objectsRef.current.length - 1]?.id ?? null);
        break;
      case "copy": copySelection(); break;
      case "cut": copySelection(); deleteSelected(); break;
      case "paste": pasteSelection(); break;
      case "add-selected-frame": addFrame(); break;
      case "duplicate": duplicateSelected(); break;
      case "delete": deleteSelected(); break;
      case "replace": if (target) { setFileTargetId(target.id); fileInputRef.current?.click(); } break;
      case "crop":
        if (target?.src) {
          setSelectedId(target.id);
          setSelectedIds([target.id]);
          setCropTargetId(target.id);
          updateSelected({ fit: "cover" }, "fit:" + target.id);
        }
        break;
      case "cover": updateSelected({ fit: "cover", cropScale: 1 }); break;
      case "contain": updateSelected({ fit: "contain", cropScale: 1 }); break;
      case "reset-crop": updateSelected({ cropScale: 1, cropX: 50, cropY: 50 }); break;
      case "rotate": rotateSelected(); break;
      case "front": bringToFront(); break;
      case "back": sendToBack(); break;
      default: break;
    }
  };

  useEffect(() => {
    if (!contextMenu) return;
    const frame = window.requestAnimationFrame(() => {
      contextMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [contextMenu]);

  useEffect(() => {
    if (!contextMenu) {
      setContextMenuPosition(null);
      return;
    }

    const positionMenu = () => {
      const menu = contextMenuRef.current;
      if (!menu) return;
      const rect = menu.getBoundingClientRect();
      const edge = 10;
      const gap = 8;
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = document.documentElement.clientHeight || window.innerHeight;

      let left = contextMenu.x + gap;
      let top = contextMenu.y + gap;
      if (left + rect.width > viewportWidth - edge) left = contextMenu.x - rect.width - gap;
      if (top + rect.height > viewportHeight - edge) top = contextMenu.y - rect.height - gap;

      setContextMenuPosition({
        left: clamp(left, edge, viewportWidth - rect.width - edge),
        top: clamp(top, edge, viewportHeight - rect.height - edge),
      });
    };

    positionMenu();
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    const dismiss = (event: PointerEvent) => {
      if ((event.target as HTMLElement | null)?.closest("[data-context-menu]")) return;
      setContextMenu(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => {
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [contextMenu, contextObject]);

  // ---- Keyboard (single handler; undo/redo and print/save live in useToolShortcuts) ----
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (photoSheetOpen) return;
      const target = event.target as HTMLElement | null;
      const typing = !!target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);
      if (event.key === " " && !typing && !(target?.closest("button, a, [role='menuitem']"))) {
        spaceRef.current = true;
        event.preventDefault();
        return;
      }
      if (target?.closest("[data-context-menu]")) return;
      if (typing) return;
      const modifier = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
      if (event.key === "Escape") {
        if (contextMenu) setContextMenu(null);
        else if (cropTargetId) setCropTargetId(null);
        else { setSelectedId(null); setSelectedIds([]); }
        return;
      }
      if (modifier && key === "a") {
        event.preventDefault();
        setSelectedIds(objectsRef.current.map((item) => item.id));
        setSelectedId(objectsRef.current[objectsRef.current.length - 1]?.id ?? null);
        return;
      }
      if (modifier && key === "c" && selectedCount) { event.preventDefault(); copySelection(); return; }
      if (modifier && key === "x" && selectedCount) { event.preventDefault(); copySelection(); deleteSelected(); return; }
      if (modifier && key === "d" && selectedCount) { event.preventDefault(); duplicateSelected(); return; }
      if (modifier && key === "]" && selectedCount) { event.preventDefault(); bringToFront(); return; }
      if (modifier && key === "[" && selectedCount) { event.preventDefault(); sendToBack(); return; }
      if (modifier && key === "0") { event.preventDefault(); setZoomMode("fit"); return; }
      if (modifier && (key === "+" || key === "=")) {
        event.preventDefault();
        setZoomMode((value) => Math.min(4, Math.round(((typeof value === "number" ? value : 1) + 0.1) * 100) / 100));
        return;
      }
      if (modifier && key === "-") {
        event.preventDefault();
        setZoomMode((value) => Math.max(0.2, Math.round(((typeof value === "number" ? value : 1) - 0.1) * 100) / 100));
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selectedCount) { event.preventDefault(); deleteSelected(); return; }
      if (!selectedCount || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const step = event.shiftKey ? 10 : event.altKey || precise ? 0.1 : 1;
      const ids = selectedIdsOrOne();
      const chosen = objectsRef.current.filter((item) => ids.includes(item.id));
      if (!chosen.length) return;
      const minX = Math.min(...chosen.map((item) => item.x)), minY = Math.min(...chosen.map((item) => item.y));
      const maxX = Math.max(...chosen.map((item) => item.x + item.width)), maxY = Math.max(...chosen.map((item) => item.y + item.height));
      const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      const moveX = clamp(dx, -minX, paperWidth - maxX), moveY = clamp(dy, -minY, paperHeight - maxY);
      commit((current) => current.map((item) => ids.includes(item.id) ? { ...item, x: item.x + moveX, y: item.y + moveY } : item), "nudge");
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " ") spaceRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [bringToFront, commit, contextMenu, copySelection, cropTargetId, deleteSelected, duplicateSelected, photoSheetOpen, precise, selectedCount, sendToBack]);

  // Ctrl/Meta + wheel zooms the stage (non-passive listener so it can preventDefault).
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoomMode((value) => {
        const current = typeof value === "number" ? value : 1;
        return Math.min(4, Math.max(0.2, Math.round((current + (event.deltaY < 0 ? 0.1 : -0.1)) * 100) / 100));
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // ---- Drop / clear ----
  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false); setDropTargetId(null);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (!files.length) return;
    const element = (event.target as HTMLElement).closest("[data-object-id]") as HTMLElement | null;
    const frame = getFrameAtClientPoint(event.clientX, event.clientY);
    const targetId = frame?.id ?? element?.dataset.objectId;
    const rect = artboardRef.current?.getBoundingClientRect();
    const point = rect ? { x: (event.clientX - rect.left) / previewScale, y: (event.clientY - rect.top) / previewScale } : undefined;
    loadFiles(files, targetId, point);
  };

  const handleClear = () => {
    if (!objectsRef.current.length || !window.confirm(t("confirmClear"))) return;
    commit([]);
    setSelectedId(null); setSelectedIds([]); setCropTargetId(null); setDropTargetId(null);
  };

  const toggleCrop = () => {
    const target = selected ?? null;
    if (!target?.src) return;
    if (cropMode) {
      setCropTargetId(null);
      return;
    }
    setCropTargetId(target.id);
    updateSelected({ fit: "cover" }, "fit:" + target.id);
  };

  // ---- Inspector panels (shared between the desktop rail and the mobile sheet) ----
  const pagePanel = (
    <section className="card p-4 space-y-3 motion-tab-panel">
      <div className="label">{t("paper")}</div>
      <div className="grid grid-cols-4 gap-1.5">
        {(["A4", "F4", "Letter", "Legal"] as PaperSize[]).map((size) => (
          <button key={size} onClick={() => setPrefs({ paper: size })} className={"rounded-lg py-2 text-xs font-semibold border transition-snappy " + (prefs.paper === size ? "bg-[color:var(--brand)] text-white border-[color:var(--brand)]" : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")}>{size}</button>
        ))}
      </div>
      <div className="label">{t("orientation")}</div>
      <div className="grid grid-cols-2 gap-1.5">
        {(["portrait", "landscape"] as Orientation[]).map((orientation) => (
          <button key={orientation} onClick={() => changeOrientationMode(orientation)} className={"rounded-lg py-2 text-xs font-semibold border capitalize transition-snappy " + (prefs.orientation === orientation ? "bg-[color:var(--brand)] text-white border-[color:var(--brand)]" : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")}>
            <Icon name={orientation === "portrait" ? "mobile" : "image"} className="mr-1" />{t(orientation)}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted leading-relaxed">{t("orientationPrintHint")}</p>
      <div className="label">{t("margin")}</div>
      <div className="grid grid-cols-4 gap-1.5">
        {(["none", "small", "normal", "large"] as Margin[]).map((value) => (
          <button key={value} onClick={() => setPrefs({ margin: value })} className={"rounded-lg py-2 text-xs font-medium border capitalize transition-snappy " + (prefs.margin === value ? "bg-[color:var(--brand)] text-white border-[color:var(--brand)]" : "border-[color:var(--line)] hover:bg-[color:var(--canvas)]")}>{t(value === "none" ? "noMargin" : value)}</button>
        ))}
      </div>
      <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--line)" }}>
        <div className="label">{t("paperBackground")}</div>
        <div className="grid grid-cols-4 gap-2">
          {PAPER_COLORS.map((color) => {
            const active = paperBackground.toUpperCase() === color.value;
            return (
              <button
                key={color.value}
                type="button"
                title={t(color.key)}
                aria-label={t(color.key)}
                aria-pressed={active}
                onClick={() => setPrefs({ background: color.value })}
                className={"h-10 rounded-lg border-2 flex items-center justify-center transition-snappy " + (active ? "ring-2 ring-[color:var(--brand)] ring-offset-1" : "hover:scale-[1.03]")}
                style={{ backgroundColor: color.value, borderColor: active ? "var(--brand)" : "var(--line)" }}
              >
                {active && <Icon name="check" className={color.key === "charcoal" ? "text-white" : "text-[color:var(--brand)]"} size="sm" />}
              </button>
            );
          })}
        </div>
        <label className="flex items-center justify-between gap-3 text-xs text-muted">
          <span>{t("customColor")}</span>
          <input
            type="color"
            aria-label={t("chooseBackground")}
            value={paperBackground}
            onChange={(event) => setPrefs({ background: event.target.value.toUpperCase() })}
            className="w-10 h-8 rounded-md border cursor-pointer bg-transparent"
            style={{ borderColor: "var(--line)" }}
          />
        </label>
        <p className="text-[11px] text-muted leading-relaxed">{t("colorPrintNote")}</p>
      </div>
    </section>
  );

  const objectPanel = (
    <section className="card p-4 space-y-3 motion-tab-panel">
      <div className="flex items-center justify-between">
        <div className="label">{t("selectedObject")}</div>
        {selected && <span className="text-[11px] text-muted truncate max-w-[130px]">{selectedCount > 1 ? selectedCount + " " + t("selectedCount") : selected.name}</span>}
      </div>
      {!selected ? (
        <p className="text-sm text-muted">{t("noSelection")}</p>
      ) : selectedCount > 1 ? (
        <p className="rounded-lg p-3 text-xs text-muted leading-relaxed" style={{ background: "var(--canvas)" }}>
          {t("multipleSelectionHint")}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField label={t("xPosition")} value={selected.x} step={precise ? 0.1 : 1} onChange={(value) => updateSelected({ x: clamp(value, 0, paperWidth - selected.width) }, "x:" + selected.id)} />
            <NumberField label={t("yPosition")} value={selected.y} step={precise ? 0.1 : 1} onChange={(value) => updateSelected({ y: clamp(value, 0, paperHeight - selected.height) }, "y:" + selected.id)} />
            <NumberField label={t("width")} value={selected.width} step={precise ? 0.1 : 1} onChange={(value) => {
              if (!selected.lockAspect) {
                updateSelected({ width: clamp(value, 8, paperWidth - selected.x) }, "w:" + selected.id);
                return;
              }
              const ratio = selected.width / selected.height;
              const width = clamp(value, 8, Math.min(paperWidth - selected.x, (paperHeight - selected.y) * ratio));
              updateSelected({ width, height: width / ratio }, "size:" + selected.id);
            }} />
            <NumberField label={t("height")} value={selected.height} step={precise ? 0.1 : 1} onChange={(value) => {
              if (!selected.lockAspect) {
                updateSelected({ height: clamp(value, 8, paperHeight - selected.y) }, "h:" + selected.id);
                return;
              }
              const ratio = selected.width / selected.height;
              const height = clamp(value, 8, Math.min(paperHeight - selected.y, (paperWidth - selected.x) / ratio));
              updateSelected({ width: height * ratio, height }, "size:" + selected.id);
            }} />
            <NumberField label={t("rotation")} value={selected.rotation} step={1} suffix="°" onChange={(value) => updateSelected({ rotation: ((value % 360) + 360) % 360 }, "rot:" + selected.id)} />
          </div>
          {selected.src && (
            <label className="flex items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={selected.lockAspect}
                onChange={(event) => updateSelected({ lockAspect: event.target.checked }, "aspect:" + selected.id)}
              />
              <span>{t("keepProportions")}</span>
            </label>
          )}
          <div>
            <div className="label mb-1.5">{t("shape")}</div>
            <div className="grid grid-cols-3 gap-1">
              {(["square", "rounded", "circle"] as FrameShape[]).map((shape) => (
                <button key={shape} aria-pressed={selected.shape === shape} onClick={() => updateSelectedShape(shape)} className={"border rounded-lg py-2 text-[10px] capitalize " + (selected.shape === shape ? "border-[color:var(--brand)] text-[color:var(--brand)] bg-[color:color-mix(in_srgb,var(--brand)_7%,transparent)]" : "border-[color:var(--line)]")}>{t(shape)}</button>
              ))}
            </div>
          </div>
          {selected.src && (
            <div>
              <div className="label mb-1.5">{t("imageAdjustment")}</div>
              <p className="text-[11px] text-muted leading-relaxed mb-2">{t("imageAdjustmentHint")}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {(["contain", "cover"] as ImageFit[]).map((fit) => (
                  <button key={fit} onClick={() => updateSelected({ fit, cropScale: 1 }, "fit:" + selected.id)} className={"btn btn-secondary " + (selected.fit === fit ? "!border-[color:var(--brand)] !text-[color:var(--brand)]" : "")}>{t(fit)}</button>
                ))}
              </div>
              <button className="btn btn-secondary w-full mt-2" onClick={() => { setFileTargetId(selected.id); fileInputRef.current?.click(); }}><Icon name="image" />{t("replaceImage")}</button>
              <div className="grid grid-cols-2 gap-1.5 mt-2">
                <button className={"btn btn-secondary !py-1.5 text-xs " + (cropMode ? "!border-[color:var(--brand)] !text-[color:var(--brand)]" : "")} onClick={toggleCrop}>
                  <Icon name="crop" />{cropMode ? t("finishCrop") : t("cropMode")}
                </button>
                <button className="btn btn-secondary !py-1.5 text-xs" onClick={() => updateSelected({ cropScale: 1, cropX: 50, cropY: 50 }, "cropreset:" + selected.id)}>
                  <Icon name="rotate" />{t("resetCrop")}
                </button>
              </div>
              <label className="block mt-2 text-xs text-muted">
                <span className="flex justify-between mb-1"><span>{t("cropZoom")}</span><span className="num">{(selected.cropScale || 1).toFixed(2)}×</span></span>
                <input type="range" min="1" max="4" step="0.05" value={selected.cropScale || 1} onChange={(event) => updateSelected({ cropScale: Number(event.target.value), fit: "cover" }, "cropZoom:" + selected.id)} className="w-full" />
              </label>
              <label className="block mt-2 text-xs text-muted">
                <span className="flex justify-between mb-1"><span>{t("cropHorizontal")}</span><span className="num">{Math.round(selected.cropX)}%</span></span>
                <input type="range" min="0" max="100" step="1" value={selected.cropX} onChange={(event) => updateSelected({ cropX: Number(event.target.value) }, "cropX:" + selected.id)} className="w-full" />
              </label>
              <label className="block mt-2 text-xs text-muted">
                <span className="flex justify-between mb-1"><span>{t("cropVertical")}</span><span className="num">{Math.round(selected.cropY)}%</span></span>
                <input type="range" min="0" max="100" step="1" value={selected.cropY} onChange={(event) => updateSelected({ cropY: Number(event.target.value) }, "cropY:" + selected.id)} className="w-full" />
              </label>
              {cropMode && <p className="text-[11px] text-muted mt-1">{t("cropDragHint")}</p>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-secondary" onClick={() => changeLayer(1)}><Icon name="chevron-up" />{t("bringForward")}</button>
            <button className="btn btn-secondary" onClick={() => changeLayer(-1)}><Icon name="chevron-down" />{t("sendBackward")}</button>
          </div>
        </>
      )}
    </section>
  );

  const layersPanel = (
    <section className="card p-4 space-y-2 motion-tab-panel">
      <div className="flex items-center justify-between gap-2">
        <div className="label">{t("layers")} · {objectCount}</div>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
        <input type="checkbox" checked={snapEnabled} onChange={(event) => setSnapEnabled(event.target.checked)} />
        <span>{t("snapping")}</span>
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted cursor-pointer">
        <input type="checkbox" checked={precise} onChange={(event) => setPrecise(event.target.checked)} />
        {t("precise")}
      </label>
      <p className="text-[11px] text-muted">{t("moveHint")}</p>
      {sortedObjects.length === 0 ? <p className="text-sm text-muted py-2">{t("noObjects")}</p> : (
        <div className="space-y-1 max-h-64 overflow-auto">
          {sortedObjects.map((item, index) => (
            <div
              key={item.id}
              className={"flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs " + (selectionRef.current.includes(item.id) ? "bg-[color:color-mix(in_srgb,var(--brand)_9%,transparent)] text-[color:var(--brand)]" : "hover:bg-[color:var(--canvas)]")}
            >
              <button
                draggable
                onClick={() => { selectOnly(item.id); setInspectorTab("position"); }}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/plain", item.id);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  reorderLayers(event.dataTransfer.getData("text/plain"), item.id);
                }}
                className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-grab active:cursor-grabbing"
                title={t("reorderLayers")}
              >
                <Icon name="grip" className="text-muted" />
                <Icon name={item.src ? "image" : "frame"} />
                <span className="flex-1 truncate">{item.name || (item.src ? t("image") : t("frame"))}</span>
                <span className="text-[10px] opacity-65">{Math.round(item.width)}×{Math.round(item.height)}</span>
              </button>
              {/* Touch-friendly reordering (HTML5 drag is desktop-only). */}
              <button type="button" className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-[color:var(--canvas)] disabled:opacity-30" aria-label={t("queueMoveUp")} disabled={index === 0} onClick={() => reorderLayers(item.id, sortedObjects[index - 1].id)}>
                <Icon name="chevron-up" size="sm" />
              </button>
              <button type="button" className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-[color:var(--canvas)] disabled:opacity-30" aria-label={t("queueMoveDown")} disabled={index === sortedObjects.length - 1} onClick={() => reorderLayers(item.id, sortedObjects[index + 1].id)}>
                <Icon name="chevron-down" size="sm" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  const inspectorBody = (
    <>
      <PreflightPanel issues={preflightIssues} compact />
      <div className="card p-1.5 grid grid-cols-3 gap-1" role="tablist" aria-label={t("inspector")}>
        {([
          { id: "page", label: t("paper"), icon: "file-pdf" },
          { id: "position", label: t("position"), icon: "expand" },
          { id: "layers", label: t("layers"), icon: "object-group" },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={inspectorTab === tab.id}
            onClick={() => setInspectorTab(tab.id)}
            className={"rounded-lg px-2 py-2 flex items-center justify-center gap-1.5 text-xs font-medium transition-snappy " + (inspectorTab === tab.id ? "bg-[color:color-mix(in_srgb,var(--brand)_9%,transparent)] text-[color:var(--brand)]" : "text-muted hover:bg-[color:var(--canvas)]")}
          >
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>
      {inspectorTab === "page" && pagePanel}
      {inspectorTab === "position" && objectPanel}
      {inspectorTab === "layers" && layersPanel}
      <div className="card p-3 text-[11px] text-muted leading-relaxed text-center">
        <Icon name="shield" className="mr-1" />{t("localPrivacy")}
      </div>
    </>
  );

  // ---- Selection action bar (contextual; replaces the always-on tool strip) ----
  const selectionBar = (
    <div className="card px-2 py-2 mb-3 no-print">
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="text-xs font-semibold shrink-0 max-w-[160px] truncate px-1">
          {selectedCount > 1 ? selectedCount + " " + t("selectedCount") : selected?.name ?? ""}
        </span>
        <span className="w-px h-5 shrink-0" style={{ background: "var(--line)" }} />
        {selectedCount === 1 && selected?.src && (
          <>
            <button className={"btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0 " + (cropMode ? "!border-[color:var(--brand)] !text-[color:var(--brand)]" : "")} onClick={toggleCrop}>
              <Icon name="crop" /> {cropMode ? t("finishCrop") : t("cropMode")}
            </button>
            <button className="btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0" onClick={() => { setFileTargetId(selected.id); fileInputRef.current?.click(); }}>
              <Icon name="image" /> {t("replaceImage")}
            </button>
            <button className={"btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0 " + (selected.fit === "cover" ? "!border-[color:var(--brand)] !text-[color:var(--brand)]" : "")} onClick={() => updateSelected({ fit: "cover" }, "fit:" + selected.id)}>{t("cover")}</button>
            <button className={"btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0 " + (selected.fit === "contain" ? "!border-[color:var(--brand)] !text-[color:var(--brand)]" : "")} onClick={() => updateSelected({ fit: "contain" }, "fit:" + selected.id)}>{t("contain")}</button>
          </>
        )}
        <button className="btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0" onClick={duplicateSelected}><Icon name="copy" /> {t("duplicate")}</button>
        <button className="btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0" onClick={rotateSelected}><Icon name="rotate" /> {t("rotateLeft")}</button>
        <button className="btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0" onClick={alignSelected}><Icon name="object-group" /> {t("centerPage")}</button>
        <button className="btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0" onClick={bringToFront}><Icon name="chevron-up" /> {t("bringToFront")}</button>
        <button className="btn btn-secondary !px-2.5 !py-1.5 text-xs shrink-0" onClick={sendToBack}><Icon name="chevron-down" /> {t("sendToBack")}</button>
        <button className="btn btn-danger !px-2.5 !py-1.5 text-xs shrink-0 ml-auto" onClick={deleteSelected}><Icon name="trash" /> {t("delete")}</button>
      </div>
    </div>
  );

  return (
    <div ref={pageRef} className={"max-w-[1560px] mx-auto " + (isMobile ? "pb-28" : "")}>
      {/* ---- Editor bar: identity, primary import actions, history, output ---- */}
      <header className="flex flex-wrap items-center gap-2 mb-3 no-print">
        <div className="flex items-center gap-2 mr-1">
          <h1 className="text-lg md:text-xl font-bold tracking-tight">{t("qpTitle")}</h1>
          <button
            type="button"
            className="chip num"
            title={t("paper")}
            onClick={() => { setInspectorTab("page"); if (isMobile) setMobileSheet("page"); }}
          >
            {prefs.paper} · {t(prefs.orientation)} · {Math.round(paperWidth)}×{Math.round(paperHeight)} mm
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-primary" onClick={() => { setFileTargetId(undefined); fileInputRef.current?.click(); }}>
            <Icon name="plus" /> {t("addImages")}
          </button>
          <button className="btn btn-secondary" onClick={() => addFrame()}>
            <Icon name="frame" /> {t("addFrame")}
          </button>
          <button ref={photoSheetButtonRef} className="btn btn-secondary" onClick={() => setPhotoSheetOpen(true)}>
            <Icon name="image" /> {t("photoSheet")}
          </button>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button className="btn btn-secondary !px-2.5" aria-label={t("undo")} title={t("undo")} onClick={undo} disabled={!canUndo}>
            <Icon name="undo" />
          </button>
          <button className="btn btn-secondary !px-2.5" aria-label={t("redo")} title={t("redo")} onClick={redo} disabled={!canRedo}>
            <Icon name="rotate-right" />
          </button>
          <button className="btn btn-secondary !px-2.5" aria-label={t("clearSheet")} title={t("clearSheet")} onClick={handleClear} disabled={!objectCount}>
            <Icon name="trash" />
          </button>
          <span className="w-px h-6 mx-0.5" style={{ background: "var(--line)" }} />
          <button className="btn btn-secondary" onClick={addToQueue} disabled={!objectCount}>
            <Icon name="layers" /> <span className="hidden md:inline">{t("queueShort")}</span>
          </button>
          <button className="btn btn-secondary" onClick={() => void savePdf()} disabled={!objectCount}>
            <Icon name="file-pdf" /> PDF
          </button>
          <button className="btn btn-primary" onClick={() => void printSheet()} disabled={!objectCount}>
            <Icon name="print" /> {t("printSheet")}
          </button>
        </div>
      </header>

      {/* ---- Presets ---- */}
      <div className="mb-3 no-print">
        <PresetBar
          target="quick-print"
          userPresets={data.presets}
          printer={data.printer}
          onApply={applyPreset}
          onSaveCurrent={saveCurrentPreset}
          onSave={(preset) => update((d) => ({ ...d, presets: [...d.presets, preset] }))}
          onDelete={(id) => update((d) => ({ ...d, presets: d.presets.filter((item) => item.id !== id) }))}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
        <section className="min-w-0">
          {selectedCount > 0 && selectionBar}

          {/* ---- Stage: the page under real zoom, with live guides ---- */}
          <div
            ref={previewRef}
            className={"relative min-h-[460px] md:min-h-[600px] rounded-2xl overflow-auto p-3 md:p-8 transition-snappy " + (dragOver ? "ring-2 ring-[color:var(--brand)]" : "")}
            style={{ background: "color-mix(in srgb, var(--canvas) 86%, var(--ink))", cursor: spaceRef.current ? "grab" : undefined }}
            onDragOver={(event) => {
              event.preventDefault(); setDragOver(true);
              const frame = getFrameAtClientPoint(event.clientX, event.clientY);
              setDropTargetId(frame?.id ?? null);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setDragOver(false); setDropTargetId(null); }
            }}
            onDrop={handleDrop}
            onContextMenu={(event) => {
              event.preventDefault();
              const element = (event.target as HTMLElement).closest("[data-object-id]") as HTMLElement | null;
              const objectId = element?.dataset.objectId ?? null;
              if (objectId) { selectOnly(objectId); setInspectorTab("position"); }
              const targetRect = element?.getBoundingClientRect();
              const keyboardContextMenu = event.clientX === 0 && event.clientY === 0;
              const anchorX = keyboardContextMenu && targetRect ? targetRect.left + targetRect.width / 2 : event.clientX;
              const anchorY = keyboardContextMenu && targetRect ? targetRect.top + targetRect.height / 2 : event.clientY;
              setContextMenuPosition(null);
              setContextMenu({ x: anchorX, y: anchorY, objectId });
            }}
          >
            <div className="sticky left-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none no-print">
              <span className="chip num pointer-events-auto">
                {prefs.paper} · {t(prefs.orientation)} · {Math.round(paperWidth)} × {Math.round(paperHeight)} mm
              </span>
              <span className="flex items-center gap-1.5 pointer-events-auto">
                <button
                  type="button"
                  className={"chip transition-snappy " + (snapEnabled ? "!border-[color:var(--brand)] text-[color:var(--brand)]" : "")}
                  aria-pressed={snapEnabled}
                  onClick={() => setSnapEnabled((value) => !value)}
                >
                  {t("snapping")}
                </button>
                <button
                  type="button"
                  className={"chip transition-snappy " + (precise ? "!border-[color:var(--brand)] text-[color:var(--brand)]" : "")}
                  aria-pressed={precise}
                  onClick={() => setPrecise((value) => !value)}
                >
                  {t("precise")}
                </button>
              </span>
            </div>

            <div className="flex items-center justify-center min-h-[400px] md:min-h-[520px]">
              <div
                ref={artboardRef}
                className="canvas-artboard relative shrink-0"
                style={{
                  width: paperWidth * previewScale,
                  height: paperHeight * previewScale,
                  touchAction: "none",
                }}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerDown={(event) => {
                  // Middle-button or Space-drag pans the stage.
                  if (event.button === 1 || (spaceRef.current && event.button === 0)) {
                    event.preventDefault();
                    if (previewRef.current) {
                      event.currentTarget.setPointerCapture(event.pointerId);
                      panRef.current = {
                        pointerId: event.pointerId,
                        startX: event.clientX,
                        startY: event.clientY,
                        scrollLeft: previewRef.current.scrollLeft,
                        scrollTop: previewRef.current.scrollTop,
                      };
                    }
                    return;
                  }
                  if ((event.target as HTMLElement).id === "print-area") {
                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    const rect = artboardRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const x = (event.clientX - rect.left) / previewScale;
                    const y = (event.clientY - rect.top) / previewScale;
                    marqueeRef.current = {
                      pointerId: event.pointerId,
                      startX: x,
                      startY: y,
                      additive: event.shiftKey,
                    };
                    setSelectionRect({ x, y, width: 0, height: 0 });
                    setContextMenu(null);
                    setCropTargetId(null);
                    if (!event.shiftKey) {
                      setSelectedId(null);
                      setSelectedIds([]);
                      setInspectorTab("page");
                    }
                  }
                }}
              >
                <div
                  id="print-area"
                  className="relative bg-white"
                  style={{
                    width: `${paperWidth}mm`,
                    height: `${paperHeight}mm`,
                    transform: `scale(${previewScale / (96 / 25.4)})`,
                    transformOrigin: "top left",
                    boxShadow: "0 12px 32px rgba(0,0,0,.22)",
                    overflow: "hidden",
                    backgroundColor: paperBackground,
                  }}
                >
                  <div
                    className="absolute pointer-events-none no-print"
                    style={{
                      left: `${margin}mm`, top: `${margin}mm`,
                      width: `${innerWidth}mm`, height: `${innerHeight}mm`,
                      border: "1px dashed #b9bec4", opacity: 0.75,
                    }}
                    aria-label={t("marginGuide")}
                  />
                  {guides.x !== null && (
                    <div className="absolute top-0 bottom-0 pointer-events-none no-print" style={{ left: `${guides.x}mm`, borderLeft: "1px solid #1677d2", zIndex: 1000 }} />
                  )}
                  {guides.y !== null && (
                    <div className="absolute left-0 right-0 pointer-events-none no-print" style={{ top: `${guides.y}mm`, borderTop: "1px solid #1677d2", zIndex: 1000 }} />
                  )}

                  {objects.length === 0 && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none" style={{ color: "#858b91" }}>
                      <div className="w-14 h-14 rounded-full flex items-center justify-center mb-3" style={{ background: "color-mix(in srgb, var(--brand) 10%, transparent)", color: "var(--brand)" }}>
                        <Icon name="image" size="lg" />
                      </div>
                      <div className="font-semibold text-sm" style={{ color: "#4b5055" }}>{t("emptyTitle")}</div>
                      <p className="text-xs mt-1 max-w-[250px]">{t("emptyHint")}</p>
                    </div>
                  )}

                  {objects.map((item) => {
                    const shape = SHAPE_STYLE[item.shape];
                    const active = selectionRef.current.includes(item.id) || item.id === selectedId;
                    const isDropTarget = item.id === dropTargetId;
                    return (
                      <div
                        key={item.id}
                        data-object-id={item.id}
                        className="canvas-object absolute select-none"
                        onPointerDown={(event) => startDrag(event, item, "move")}
                        style={{
                          left: `${item.x}mm`, top: `${item.y}mm`,
                          width: `${item.width}mm`, height: `${item.height}mm`,
                          transform: "rotate(" + item.rotation + "deg)",
                          transformOrigin: "center center", zIndex: item.zIndex,
                          cursor: cropMode && cropTargetId === item.id ? "grab" : "move", touchAction: "none",
                          outline: isDropTarget ? "2px solid #1677d2" : active ? "2px solid var(--brand)" : "none",
                          outlineOffset: isDropTarget || active ? "2px" : "0",
                        }}
                        title={item.name}
                      >
                        <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: shape.borderRadius, clipPath: shape.clipPath }}>
                          {item.src ? (
                            <img src={item.src} alt={item.name} draggable={false} className="w-full h-full pointer-events-none" style={{ objectFit: item.fit, objectPosition: item.cropX + "% " + item.cropY + "%", transform: "scale(" + item.cropScale + ")", transformOrigin: "center center", display: "block" }} />
                          ) : (
                            <div className="canvas-frame-placeholder w-full h-full flex flex-col items-center justify-center text-center p-2" style={{ background: "transparent", border: "1.5px dashed #aeb4bb", color: "#666" }}>
                              <Icon name="image" size="lg" />
                              <span className="canvas-frame-hint text-[10px] font-medium mt-1">{t("dropToFill")}</span>
                            </div>
                          )}
                        </div>
                        {active && (
                          <>
                            <div className="absolute inset-0 pointer-events-none no-print" style={{ border: "1px solid var(--brand)", borderRadius: shape.borderRadius }} />
                            {selectedCount <= 1 && (
                              <>
                                <div className="absolute left-1/2 -top-5 -translate-x-1/2 w-px h-4 no-print" style={{ background: "var(--brand)" }} />
                                <button
                                  type="button"
                                  className="absolute left-1/2 -top-10 -translate-x-1/2 w-8 h-8 lg:w-6 lg:h-6 rounded-full border-2 border-white shadow-sm flex items-center justify-center no-print"
                                  style={{ background: "var(--brand)", color: "#fff", cursor: "grab", touchAction: "none" }}
                                  onPointerDown={(event) => startDrag(event, item, "rotate")}
                                  aria-label={t("rotateObject")}
                                  title={t("rotateObject")}
                                >
                                  <Icon name="rotate" size="2xs" />
                                </button>
                              </>
                            )}
                            {selectedCount <= 1 && (["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const).map((handle) => (
                              <HandleDot
                                key={handle}
                                handle={handle}
                                label={t("resize")}
                                onPointerDown={(event) => startDrag(event, item, "resize", handle)}
                              />
                            ))}
                          </>
                        )}
                      </div>
                    );
                  })}
                  {selectionRect && (
                    <div
                      className="absolute pointer-events-none no-print"
                      style={{
                        left: selectionRect.x + "mm",
                        top: selectionRect.y + "mm",
                        width: selectionRect.width + "mm",
                        height: selectionRect.height + "mm",
                        border: "1px solid #1677d2",
                        background: "rgba(22,119,210,.12)",
                        zIndex: 9999,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="sticky bottom-2 left-0 flex justify-center pointer-events-none no-print">
              <div className="pointer-events-auto">
                <ZoomDock
                  mode={zoomMode}
                  onChange={setZoomMode}
                  label={t("zoom")}
                  fitLabel={t("zoomFit")}
                  zoomInLabel={t("zoomIn")}
                  zoomOutLabel={t("zoomOut")}
                  ariaLabel={t("zoom")}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Desktop inspector rail */}
        {!isMobile && (
          <aside ref={inspectorRef} className="space-y-4 no-print">
            {inspectorBody}
          </aside>
        )}
      </div>

      {/* ---- Context menu (unchanged behavior, restyled rows) ---- */}
      {contextMenu && createPortal((
        <div
          ref={contextMenuRef}
          data-context-menu
          role="menu"
          aria-label={contextObject ? contextObject.name : t("quickActions")}
          className="fixed z-[10000] w-[224px] max-w-[calc(100vw-20px)] max-h-[calc(100dvh-20px)] overflow-y-auto overscroll-contain rounded-xl border p-1.5 shadow-xl no-print"
          style={{
            left: contextMenuPosition?.left ?? clamp(contextMenu.x + 8, 10, window.innerWidth - 234),
            top: contextMenuPosition?.top ?? clamp(contextMenu.y + 8, 10, window.innerHeight - 260),
            background: "var(--surface)",
            borderColor: "var(--line)",
          }}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setContextMenu(null);
              return;
            }
            const items = Array.from(contextMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
            if (!items.length) return;
            const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
            let nextIndex = currentIndex;
            if (event.key === "ArrowDown") nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
            else if (event.key === "ArrowUp") nextIndex = currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
            else if (event.key === "Home") nextIndex = 0;
            else if (event.key === "End") nextIndex = items.length - 1;
            else return;
            event.preventDefault();
            items[nextIndex]?.focus();
          }}
        >
          {contextObject ? (
            <>
              <div className="px-2.5 pt-1.5 pb-2">
                <div className="text-xs font-semibold truncate">{contextObject.name}</div>
                <div className="text-[10px] text-muted mt-0.5">
                  {contextObject.src ? t("image") : t("frame")} · {Math.round(contextObject.width)} × {Math.round(contextObject.height)} mm
                </div>
              </div>
              <div className="my-1 border-t" style={{ borderColor: "var(--line)" }} />
              <ContextAction label={t("copy")} icon="copy" onClick={() => runContextAction("copy")} />
              <ContextAction label={t("cut")} icon="scissors" onClick={() => runContextAction("cut")} />
              <ContextAction label={t("duplicate")} icon="copy" onClick={() => runContextAction("duplicate")} />
              {objects.length > 1 && <ContextAction label={t("selectAll")} icon="object-group" onClick={() => runContextAction("select-all")} />}
              {contextObject.src && (
                <>
                  <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">{t("imageFit")}</div>
                  <ContextAction label={t("cropMode")} icon="crop" onClick={() => runContextAction("crop")} />
                  <ContextAction label={t("cover")} icon="expand" onClick={() => runContextAction("cover")} />
                  <ContextAction label={t("contain")} icon="compress" onClick={() => runContextAction("contain")} />
                  <ContextAction label={t("resetCrop")} icon="rotate" onClick={() => runContextAction("reset-crop")} />
                  <ContextAction label={t("replaceImage")} icon="image" onClick={() => runContextAction("replace")} />
                </>
              )}
              {!contextObject.src && contextObject.kind === "frame" && (
                <ContextAction label={t("addImage")} icon="image" onClick={() => runContextAction("replace")} />
              )}
              <div className="my-1 border-t" style={{ borderColor: "var(--line)" }} />
              <ContextAction label={t("rotateLeft")} icon="rotate" onClick={() => runContextAction("rotate")} />
              {objects.length > 1 && (
                <>
                  <ContextAction label={t("bringToFront")} icon="chevron-up" onClick={() => runContextAction("front")} />
                  <ContextAction label={t("sendToBack")} icon="chevron-down" onClick={() => runContextAction("back")} />
                </>
              )}
              <div className="my-1 border-t" style={{ borderColor: "var(--line)" }} />
              <ContextAction label={t("delete")} icon="trash" danger onClick={() => runContextAction("delete")} />
            </>
          ) : (
            <>
              {objects.length > 0 && <ContextAction label={t("selectAll")} icon="object-group" onClick={() => runContextAction("select-all")} />}
              {clipboardCount > 0 && <ContextAction label={t("paste")} icon="paste" onClick={() => runContextAction("paste")} />}
              {objects.length > 0 && <div className="my-1 border-t" style={{ borderColor: "var(--line)" }} />}
              <ContextAction label={t("addFrame")} icon="frame" onClick={() => runContextAction("add-selected-frame")} />
            </>
          )}
        </div>
      ), document.body)}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) loadFiles(files, fileTargetId);
          setFileTargetId(undefined);
          event.target.value = "";
        }}
      />

      <PhotoSheetBuilder open={photoSheetOpen} onClose={() => setPhotoSheetOpen(false)} />

      {/* ---- Mobile: bottom sheet for the inspector + a real touch action bar ---- */}
      <BottomSheet
        open={isMobile && mobileSheet !== null}
        onClose={() => setMobileSheet(null)}
        title={mobileSheet === "page" ? t("paper") : mobileSheet === "layers" ? t("layers") : t("position")}
      >
        {mobileSheet === "page" && pagePanel}
        {mobileSheet === "position" && objectPanel}
        {mobileSheet === "layers" && layersPanel}
        <div className="mt-3">
          <PreflightPanel issues={preflightIssues} compact />
        </div>
      </BottomSheet>

      {isMobile && (
        <MobileActionBar
          onAdd={() => { setFileTargetId(undefined); fileInputRef.current?.click(); }}
          onFrame={() => addFrame()}
          onObject={() => { setInspectorTab("position"); setMobileSheet("position"); }}
          onLayers={() => { setInspectorTab("layers"); setMobileSheet("layers"); }}
          onPrint={() => {
            if (objectCount) void printSheet();
            else toast.push(t("emptyHint"), "error");
          }}
          labels={{ add: t("addImages"), frame: t("addFrame"), object: t("position"), layers: t("layers"), print: t("printSheet") }}
          disabled={false}
        />
      )}
    </div>
  );
}
