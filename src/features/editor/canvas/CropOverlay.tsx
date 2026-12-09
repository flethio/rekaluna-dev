import type { PointerEvent } from "react";
import type { ImageElement } from "../doc/types";

export function CropOverlay({
  image,
  zoom,
  onPointerDown,
}: {
  image: ImageElement;
  zoom: number;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className="editor-crop-overlay"
      data-editor-overlay
      role="application"
      aria-label="Drag the photo to reposition the crop"
      title="Drag to reposition the photo inside its frame"
      style={{
        left: image.x * zoom,
        top: image.y * zoom,
        width: image.w * zoom,
        height: image.h * zoom,
        transform: image.rotation ? `rotate(${image.rotation}deg)` : undefined,
      }}
      onPointerDown={onPointerDown}
    >
      <span className="editor-crop-instruction">Drag photo to reposition</span>
      <span className="editor-crop-focal" aria-hidden="true" />
    </div>
  );
}
