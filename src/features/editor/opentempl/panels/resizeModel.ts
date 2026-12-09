import type { DesignSnapshot, DrawElement, Element, ImageElement, LineElement, ShapeElement, TableElement, TextElement, VideoElement } from '../doc/types';

export type ResizeMode = 'fit' | 'stretch';
export interface ResizeAnchor {
  x: number;
  y: number;
}
export type AssetSize = (id: string) => { width: number; height: number } | undefined;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function coverCrop(iw: number, ih: number, w: number, h: number, previous?: ImageElement['crop']) {
  const imageRatio = iw / ih;
  const boxRatio = w / h;
  const crop = imageRatio > boxRatio
    ? { w: boxRatio / imageRatio, h: 1 }
    : { w: 1, h: imageRatio / boxRatio };
  const focusX = previous ? previous.x + previous.w / 2 : 0.5;
  const focusY = previous ? previous.y + previous.h / 2 : 0.5;
  return {
    x: clamp(focusX - crop.w / 2, 0, 1 - crop.w),
    y: clamp(focusY - crop.h / 2, 0, 1 - crop.h),
    ...crop,
  };
}

function scaleStyles(element: Element, scale: number): Element {
  const next = { ...element } as Element;
  if (element.shadow) {
    next.shadow = {
      ...element.shadow,
      x: element.shadow.x * scale,
      y: element.shadow.y * scale,
      blur: element.shadow.blur * scale,
    };
  }
  if (element.blur !== undefined) next.blur = element.blur * scale;

  if (element.type === 'text') (next as TextElement).fontSize = round1(element.fontSize * scale);
  if (element.type === 'table') {
    const table = next as TableElement;
    table.fontSize = round1(element.fontSize * scale);
    table.radius = element.radius * scale;
  }
  if (element.type === 'shape') {
    const shape = next as ShapeElement;
    shape.radius = element.radius * scale;
    if (element.stroke) shape.stroke = { ...element.stroke, width: element.stroke.width * scale };
    if (element.fill.type === 'pattern') shape.fill = { ...element.fill, scale: element.fill.scale * scale };
  }
  if (element.type === 'line') (next as LineElement).width = Math.max(0.5, element.width * scale);
  if (element.type === 'image') {
    const image = next as ImageElement;
    image.radius = element.radius * scale;
    if (element.border) image.border = { ...element.border, width: element.border.width * scale };
  }
  if (element.type === 'video') (next as VideoElement).radius = element.radius * scale;
  if (element.type === 'draw') (next as DrawElement).paths = element.paths.map((path) => ({ ...path, width: path.width * scale }));
  return next;
}

/**
 * Resize a complete design without mutating its source snapshot.
 *
 * `fit` uniformly scales content and leaves any extra room around it. The
 * selected anchor determines where that extra room goes. `stretch` fills the
 * new page by scaling the horizontal and vertical axes independently.
 */
export function resizeSnapshot(
  snap: DesignSnapshot,
  width: number,
  height: number,
  assetSize: AssetSize,
  mode: ResizeMode = 'fit',
  anchor: ResizeAnchor = { x: 0.5, y: 0.5 },
): DesignSnapshot {
  const oldWidth = snap.meta.width;
  const oldHeight = snap.meta.height;
  if (![oldWidth, oldHeight, width, height].every(Number.isFinite) || oldWidth <= 0 || oldHeight <= 0 || width <= 0 || height <= 0) {
    throw new RangeError('Design dimensions must be finite positive numbers');
  }

  const rawX = width / oldWidth;
  const rawY = height / oldHeight;
  const fitScale = Math.min(rawX, rawY);
  const scaleX = mode === 'fit' ? fitScale : rawX;
  const scaleY = mode === 'fit' ? fitScale : rawY;
  const styleScale = Math.sqrt(scaleX * scaleY);
  const alignX = clamp(anchor.x, 0, 1);
  const alignY = clamp(anchor.y, 0, 1);
  const offsetX = mode === 'fit' ? (width - oldWidth * scaleX) * alignX : 0;
  const offsetY = mode === 'fit' ? (height - oldHeight * scaleY) * alignY : 0;

  const elements: Record<string, Element> = {};
  for (const [id, element] of Object.entries(snap.elements)) {
    const fullCanvas = !element.rotation
      && element.x <= 1
      && element.y <= 1
      && element.x + element.w >= oldWidth - 1
      && element.y + element.h >= oldHeight - 1;
    const next = scaleStyles(element, styleScale);

    if (fullCanvas) {
      next.x = 0;
      next.y = 0;
      next.w = width;
      next.h = height;
    } else {
      next.x = element.x * scaleX + offsetX;
      next.y = element.y * scaleY + offsetY;
      next.w = element.w * scaleX;
      next.h = element.h * scaleY;
    }

    if (element.type === 'image' && next.type === 'image' && element.assetId) {
      const image = next as ImageElement;
      const size = assetSize(element.assetId);
      const ratioChanged = Math.abs(image.w / image.h - element.w / element.h) > 1e-6;
      if (size && size.width > 0 && size.height > 0 && ratioChanged) image.crop = coverCrop(size.width, size.height, image.w, image.h, element.crop);
    }

    elements[id] = next;
  }

  return {
    ...snap,
    meta: { ...snap.meta, width: Math.round(width), height: Math.round(height) },
    elements,
  };
}
