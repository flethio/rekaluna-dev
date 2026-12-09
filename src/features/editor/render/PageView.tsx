import { memo } from "react";
import type { Element, Page } from "../doc/types";
import { ElementView } from "./ElementView";
import { fillDef, fillRef } from "./fills";
import { useRenderEnv } from "./RenderContext";
import { mmToPx } from "../print/units";

interface Props {
  page: Page;
  elements: Record<string, Element>;
  width: number;
  height: number;
  className?: string;
  style?: React.CSSProperties;
  displayWidth?: number | string;
  displayHeight?: number | string;
  print?: { bleedPx?: number; slugPx?: number; cropMarks?: boolean };
}

/** One shared page renderer for the editable stage, page thumbnails, preview and export. */
export const PageView = memo(function PageView({ page, elements, width, height, className, style, displayWidth, displayHeight, print }: Props) {
  const env = useRenderEnv();
  const bleed = Math.max(0, print?.bleedPx ?? 0);
  const slug = Math.max(0, print?.slugPx ?? (print?.cropMarks ? mmToPx(7) : 0));
  const outer = bleed + slug;
  const bgId = `${env.idPrefix ?? ""}bg-${page.id}`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${-outer} ${-outer} ${width + outer * 2} ${height + outer * 2}`}
      width={displayWidth ?? width + outer * 2}
      height={displayHeight ?? height + outer * 2}
      className={className}
      style={{ display: "block", overflow: "hidden", ...style }}
    >
      <defs>{fillDef(bgId, page.background, width + bleed * 2, height + bleed * 2, env.assetUrl)}</defs>
      <rect x={-bleed} y={-bleed} width={width + bleed * 2} height={height + bleed * 2} fill={fillRef(bgId, page.background)} />
      {page.elementIds.map((id) => {
        const element = elements[id];
        return element ? <ElementView key={id} el={element} /> : null;
      })}
      {print?.cropMarks ? <CropMarks width={width} height={height} bleed={bleed} /> : null}
    </svg>
  );
});

function CropMarks({ width, height, bleed }: { width: number; height: number; bleed: number }) {
  const gap = bleed + mmToPx(1.5);
  const length = mmToPx(5);
  const left = 0;
  const right = width;
  const top = 0;
  const bottom = height;
  return (
    <g fill="none" stroke="#141414" strokeWidth={mmToPx(0.2)} pointerEvents="none">
      <path d={`M${left} ${-(gap + length)}V${-gap} M${-(gap + length)} ${top}H${-gap} M${right} ${-(gap + length)}V${-gap} M${right + gap} ${top}H${right + gap + length}`} />
      <path d={`M${left} ${height + gap}V${height + gap + length} M${-(gap + length)} ${bottom}H${-gap} M${right} ${height + gap}V${height + gap + length} M${right + gap} ${bottom}H${right + gap + length}`} />
    </g>
  );
}
