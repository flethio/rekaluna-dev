import { memo } from "react";
import type { Element, ImageElement, LineElement, ShapeElement, TextElement } from "../doc/types";
import { layoutText } from "../text/layout";
import { shapePath } from "./shapes";
import { fillDef, fillRef } from "./fills";
import { useRenderEnv } from "./RenderContext";

/**
 * Adapted from OpenTempl's SVG ElementView. Editing, print preview and export
 * share these element primitives so object geometry and crop are not redrawn
 * by a second renderer.
 */
export const ElementView = memo(function ElementView({ el }: { el: Element }) {
  const env = useRenderEnv();
  if (el.hidden && env.mode !== "thumb") return null;
  if (env.hiddenIds?.has(el.id)) return null;
  const cx = el.w / 2;
  const cy = el.h / 2;
  const transform = `translate(${el.x} ${el.y})${el.rotation ? ` rotate(${el.rotation} ${cx} ${cy})` : ""}${el.flipX || el.flipY ? ` translate(${cx} ${cy}) scale(${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1}) translate(${-cx} ${-cy})` : ""}`;
  return (
    <g transform={transform} opacity={el.opacity} data-id={el.id} role={el.alt ? "img" : undefined} aria-label={el.alt || undefined}>
      {el.alt ? <title>{el.alt}</title> : null}
      {el.type === "image" ? <ImageView el={el} /> : null}
      {el.type === "text" ? <TextView el={el} /> : null}
      {el.type === "shape" ? <ShapeView el={el} /> : null}
      {el.type === "line" ? <LineView el={el} /> : null}
    </g>
  );
});

function ShapeView({ el }: { el: ShapeElement }) {
  const env = useRenderEnv();
  const id = `${env.idPrefix ?? ""}shape-${el.id}`;
  const d = el.path ?? shapePath(el.shape, el.w, el.h, el.radius);
  return (
    <>
      <defs>{fillDef(id, el.fill, el.w, el.h, env.assetUrl)}</defs>
      <path d={d} fill={fillRef(id, el.fill)} fillRule={el.shape === "path" ? "evenodd" : undefined} stroke={el.stroke?.color ?? "none"} strokeWidth={el.stroke?.width ?? 0} strokeDasharray={dashArray(el.stroke?.dash, el.stroke?.width ?? 0)} strokeLinejoin="round" />
    </>
  );
}

function ImageView({ el }: { el: ImageElement }) {
  const env = useRenderEnv();
  const url = env.assetUrl(el.assetId);
  const id = `${env.idPrefix ?? ""}clip-${el.id}`;
  const d = el.mask ? shapePath(el.mask, el.w, el.h, el.radius) : shapePath("rect", el.w, el.h, el.radius);
  const crop = el.crop?.w > 0 && el.crop?.h > 0 ? el.crop : { x: 0, y: 0, w: 1, h: 1 };
  const imageWidth = el.w / crop.w;
  const imageHeight = el.h / crop.h;
  return (
    <>
      <defs><clipPath id={id}><path d={d} /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        {url ? (
          el.fit === "contain" ? (
            <image href={url} x={0} y={0} width={el.w} height={el.h} preserveAspectRatio="xMidYMid meet" />
          ) : (
            <image href={url} x={-crop.x * imageWidth} y={-crop.y * imageHeight} width={imageWidth} height={imageHeight} preserveAspectRatio="none" />
          )
        ) : (
          <>
            <path d={d} fill="#F3F4F5" stroke="#A8ADB1" strokeWidth={1.5} strokeDasharray="6 5" />
            <path d={`M${el.w * 0.38} ${el.h * 0.5}h${el.w * 0.24} M${el.w * 0.5} ${el.h * 0.38}v${el.h * 0.24}`} stroke="#969B9F" strokeWidth={Math.max(2, Math.min(el.w, el.h) * 0.025)} strokeLinecap="round" />
          </>
        )}
      </g>
      {el.border && el.border.width > 0 ? <path d={d} fill="none" stroke={el.border.color} strokeWidth={el.border.width * 2} strokeDasharray={dashArray(el.border.dash, el.border.width)} /> : null}
    </>
  );
}

function TextView({ el }: { el: TextElement }) {
  const env = useRenderEnv();
  const layout = layoutText(el, env.fontsVersion);
  const clipId = `${env.idPrefix ?? ""}text-clip-${el.id}`;
  return (
    <>
      <defs><clipPath id={clipId}><rect x={0} y={0} width={el.w} height={Math.max(el.h, layout.height)} /></clipPath></defs>
      <g clipPath={`url(#${clipId})`}>
        {layout.lines.map((line, lineIndex) => (
          <g key={lineIndex}>
            {line.prefix ? <text x={line.prefixX ?? 0} y={line.y} fontFamily={el.fontFamily} fontSize={el.fontSize} fill={el.color}>{line.prefix}</text> : null}
            {line.segments.map((segment, segmentIndex) => (
              <text
                key={segmentIndex}
                x={segment.x}
                y={line.y}
                fontFamily={el.fontFamily}
                fontSize={el.fontSize}
                fontWeight={segment.style.fontWeight}
                fontStyle={segment.style.italic ? "italic" : "normal"}
                textDecoration={[segment.style.underline ? "underline" : "", segment.style.strike ? "line-through" : ""].filter(Boolean).join(" ") || undefined}
                letterSpacing={`${(el.letterSpacing / 1000) * el.fontSize}px`}
                fill={segment.style.color ?? el.color}
              >{segment.text}</text>
            ))}
          </g>
        ))}
      </g>
    </>
  );
}

function LineView({ el }: { el: LineElement }) {
  const y = el.h / 2;
  const markerId = `arrow-${el.id}`;
  return (
    <>
      {el.end !== "none" ? <defs><marker id={markerId} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="strokeWidth"><path d="M0 0L10 5L0 10z" fill={el.color} /></marker></defs> : null}
      <path d={`M0 ${y}L${el.w} ${y}`} fill="none" stroke={el.color} strokeWidth={el.width} strokeLinecap="round" strokeDasharray={dashArray(el.dash, el.width)} markerEnd={el.end !== "none" ? `url(#${markerId})` : undefined} />
      <rect x={0} y={0} width={el.w} height={el.h} fill="transparent" />
    </>
  );
}

function dashArray(dash: "solid" | "dash" | "dot" | undefined, width: number) {
  if (dash === "dash") return `${width * 3} ${width * 2}`;
  if (dash === "dot") return `0.01 ${width * 2}`;
  return undefined;
}
