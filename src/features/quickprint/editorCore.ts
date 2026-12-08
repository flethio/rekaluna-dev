// Pure interaction core for the Quick Print editor: history with coalescing,
// rotation-aware resize math, snapping, marquee hit-testing, and zoom.
// Everything here is side-effect free and unit-tested.

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees, clockwise, around the box center. */
  rotation: number;
}

export interface SizeBounds {
  width: number;
  height: number;
}

const MIN_SIZE = 8;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

// ---------------------------------------------------------------------------
// History: undo/redo with coalescing (one step per gesture, not per tick) and
// selection restoration. Depth-limited; object graphs are stored by reference.
// ---------------------------------------------------------------------------

interface HistoryEntry<S> {
  state: S;
  selection: string[];
  key?: string;
  at: number;
}

export const COALESCE_MS = 1200;

export class EditorHistory<S> {
  private past: HistoryEntry<S>[] = [];
  private future: HistoryEntry<S>[] = [];
  private readonly limit: number;
  private now: () => number;

  constructor(limit = 60, now: () => number = () => Date.now()) {
    this.limit = limit;
    this.now = now;
  }

  /** Record `state` (the state BEFORE a change) so it can be restored. */
  push(state: S, selection: string[], key?: string): void {
    const at = this.now();
    const top = this.past[this.past.length - 1];
    // Coalesce: rapid changes with the same key (slider drag, number typing)
    // keep only the state from before the gesture started.
    if (key && top && top.key === key && at - top.at < COALESCE_MS) {
      top.at = at;
      this.future = [];
      return;
    }
    this.past.push({ state, selection: [...selection], key, at });
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current: S, currentSelection: string[]): { state: S; selection: string[] } | null {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({ state: current, selection: [...currentSelection], at: this.now() });
    return { state: entry.state, selection: entry.selection };
  }

  redo(current: S, currentSelection: string[]): { state: S; selection: string[] } | null {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({ state: current, selection: [...currentSelection], at: this.now() });
    return { state: entry.state, selection: entry.selection };
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}

// ---------------------------------------------------------------------------
// Resize: handle drags in the object's LOCAL frame, with stable anchors.
// Corner handles anchor the opposite corner; edge handles anchor the opposite
// edge and keep the cross axis centered. Aspect lock preserves the ratio.
// ---------------------------------------------------------------------------

function rotatePoint(x: number, y: number, degrees: number): { x: number; y: number } {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

export function resizeBox(
  handle: ResizeHandle,
  start: Box,
  dxPage: number,
  dyPage: number,
  opts: { lockAspect: boolean; bounds: SizeBounds; minSize?: number },
): Box {
  const minSize = opts.minSize ?? MIN_SIZE;
  // Work in the object's unrotated frame.
  const local = rotatePoint(dxPage, dyPage, -start.rotation);

  const growsRight = handle.includes("e");
  const growsLeft = handle.includes("w");
  const growsDown = handle.includes("s");
  const growsUp = handle.includes("n");

  let width = start.width;
  let height = start.height;
  if (growsRight) width = start.width + local.x;
  if (growsLeft) width = start.width - local.x;
  if (growsDown) height = start.height + local.y;
  if (growsUp) height = start.height - local.y;

  if (opts.lockAspect) {
    const ratio = start.width / start.height;
    const widthChange = Math.abs(width - start.width) / Math.max(1, start.width);
    const heightChange = Math.abs(height - start.height) / Math.max(1, start.height);
    const horizontal = growsRight || growsLeft;
    const vertical = growsUp || growsDown;
    // Edge handles drive their own axis; corners follow the dominant drag.
    const widthDriven = horizontal && !vertical
      ? true
      : !horizontal && vertical
        ? false
        : widthChange >= heightChange;
    if (widthDriven) height = width / ratio;
    else width = height * ratio;
  }

  width = Math.max(minSize, width);
  height = Math.max(minSize, height);

  // Anchor point in top-left local coordinates, and its offset from the center.
  const anchorX = growsLeft ? start.width : growsRight ? 0 : start.width / 2;
  const anchorY = growsUp ? start.height : growsDown ? 0 : start.height / 2;
  const startCenter = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
  const startRel = rotatePoint(anchorX - start.width / 2, anchorY - start.height / 2, start.rotation);
  const anchorPage = { x: startCenter.x + startRel.x, y: startCenter.y + startRel.y };

  const anchorX2 = growsLeft ? width : growsRight ? 0 : width / 2;
  const anchorY2 = growsUp ? height : growsDown ? 0 : height / 2;
  const rel2 = rotatePoint(anchorX2 - width / 2, anchorY2 - height / 2, start.rotation);

  let x = anchorPage.x - rel2.x - width / 2;
  let y = anchorPage.y - rel2.y - height / 2;

  // Keep the unrotated box within the page while it is upright; rotated boxes
  // may overhang (the preflight check reports objects fully outside the page).
  const upright = Math.abs(start.rotation % 180) < 0.01;
  if (upright) {
    x = clamp(x, 0, Math.max(0, opts.bounds.width - width));
    y = clamp(y, 0, Math.max(0, opts.bounds.height - height));
    width = Math.min(width, opts.bounds.width);
    height = Math.min(height, opts.bounds.height);
  }

  return { x, y, width, height, rotation: start.rotation };
}

// ---------------------------------------------------------------------------
// Zoom: "fit" sizes the page to the stage; numbers are fractions of true print
// size (1 = 100% actual size on a CSS-96dpi screen).
// ---------------------------------------------------------------------------

export const TRUE_SIZE_SCALE = 96 / 25.4; // px per mm at 100%

export function previewScaleFor(
  mode: "fit" | number,
  stage: { width: number; height: number },
  paper: SizeBounds,
  padding = 56,
): number {
  if (mode === "fit") {
    const usableW = Math.max(80, stage.width - padding);
    const usableH = Math.max(80, stage.height - padding);
    return clamp(Math.min(usableW / paper.width, usableH / paper.height), 0.15, 4);
  }
  return clamp(TRUE_SIZE_SCALE * mode, 0.5, 40);
}

// ---------------------------------------------------------------------------
// Snapping: page edges/centers and other objects' edges/centers.
// ---------------------------------------------------------------------------

export interface SnapResult {
  value: number;
  guide: number | null;
}

export function snapAxis(
  value: number,
  size: number,
  axis: "x" | "y",
  excludeId: string,
  others: Array<{ id: string; x: number; y: number; width: number; height: number }>,
  pageLength: number,
  threshold = 2.6,
): SnapResult {
  const candidates: Array<{ value: number; guide: number }> = [
    { value: 0, guide: 0 },
    { value: pageLength - size, guide: pageLength },
    { value: (pageLength - size) / 2, guide: pageLength / 2 },
  ];
  for (const other of others) {
    if (other.id === excludeId) continue;
    const start = axis === "x" ? other.x : other.y;
    const extent = axis === "x" ? other.width : other.height;
    candidates.push(
      { value: start, guide: start },
      { value: start + extent - size, guide: start + extent },
      { value: start + (extent - size) / 2, guide: start + extent / 2 },
    );
  }
  let best = value;
  let guide: number | null = null;
  let distance = threshold;
  for (const candidate of candidates) {
    const delta = Math.abs(candidate.value - value);
    if (delta < distance) {
      best = candidate.value;
      guide = candidate.guide;
      distance = delta;
    }
  }
  return { value: clamp(best, 0, Math.max(0, pageLength - size)), guide };
}

// ---------------------------------------------------------------------------
// Marquee + z-order
// ---------------------------------------------------------------------------

export function marqueeHits<T extends Box & { id: string }>(
  objects: T[],
  rect: { x: number; y: number; width: number; height: number },
): string[] {
  return objects
    .filter((item) =>
      item.x < rect.x + rect.width
      && item.x + item.width > rect.x
      && item.y < rect.y + rect.height
      && item.y + item.height > rect.y,
    )
    .map((item) => item.id);
}

/** Keep zIndex values unique and gapless (highest = topmost). */
export function normalizeZ<T extends { id: string; zIndex: number }>(objects: T[]): T[] {
  const ordered = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  return objects.map((item) => {
    const rank = ordered.findIndex((other) => other.id === item.id);
    return rank >= 0 && item.zIndex !== rank + 1 ? { ...item, zIndex: rank + 1 } : item;
  });
}

export function topZ(objects: Array<{ zIndex: number }>): number {
  return objects.reduce((max, item) => Math.max(max, item.zIndex), 0);
}
