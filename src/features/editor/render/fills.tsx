import type { Fill } from "../doc/types";

export function fillDef(id: string, fill: Fill, width: number, height: number, assetUrl: (id: string | null | undefined) => string | undefined) {
  if (fill.type === "linear") {
    const angle = ((fill.angle - 90) * Math.PI) / 180;
    const dx = Math.cos(angle) / 2;
    const dy = Math.sin(angle) / 2;
    return (
      <linearGradient id={id} x1={0.5 - dx} y1={0.5 - dy} x2={0.5 + dx} y2={0.5 + dy}>
        {fill.stops.map((stop, index) => <stop key={index} offset={stop.offset} stopColor={stop.color} />)}
      </linearGradient>
    );
  }
  if (fill.type === "radial") {
    return <radialGradient id={id} cx="0.5" cy="0.5" r="0.7">{fill.stops.map((stop, index) => <stop key={index} offset={stop.offset} stopColor={stop.color} />)}</radialGradient>;
  }
  if (fill.type === "image") {
    const url = assetUrl(fill.assetId);
    if (!url) return null;
    return (
      <pattern id={id} patternUnits="userSpaceOnUse" width={width} height={height}>
        <image href={url} width={width} height={height} preserveAspectRatio={fill.fit === "cover" ? "xMidYMid slice" : "xMidYMid meet"} opacity={fill.opacity} />
      </pattern>
    );
  }
  if (fill.type === "pattern") {
    const size = Math.max(4, fill.scale);
    const body = fill.kind === "dots"
      ? <circle cx={size / 2} cy={size / 2} r={size * 0.18} fill={fill.color} />
      : fill.kind === "stripes" || fill.kind === "diagonal"
        ? <path d={`M${-size} ${size} L${size} ${-size} M0 ${size * 2} L${size * 2} 0`} stroke={fill.color} strokeWidth={size * 0.14} />
        : <path d={`M${size} 0 V${size} M0 ${size} H${size}`} stroke={fill.color} strokeWidth={Math.max(1, size * 0.06)} />;
    return <pattern id={id} patternUnits="userSpaceOnUse" width={size} height={size}><rect width={size} height={size} fill={fill.background} />{body}</pattern>;
  }
  return null;
}

export function fillRef(id: string, fill: Fill) {
  return fill.type === "solid" ? fill.color : `url(#${id})`;
}
