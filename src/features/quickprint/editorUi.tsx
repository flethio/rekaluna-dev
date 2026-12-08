// Presentational building blocks for the Quick Print editor.
// No editor state lives here — everything is props and callbacks.

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Icon } from "../../lib/icons";

// ---------------------------------------------------------------------------
// Icon button with a real tooltip + accessible label
// ---------------------------------------------------------------------------

export function EditorIconButton({
  icon,
  label,
  onClick,
  disabled = false,
  danger = false,
  active = false,
  size = "md",
}: {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  active?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={
        "rounded-lg border flex items-center justify-center transition-snappy disabled:opacity-40 disabled:cursor-not-allowed "
        + (size === "sm" ? "w-9 h-9 " : "w-10 h-10 ")
        + (danger
          ? "text-red-700 hover:bg-red-50 border-transparent "
          : active
            ? "text-[color:var(--brand)] border-[color:var(--brand)] bg-[color:color-mix(in_srgb,var(--brand)_8%,transparent)] "
            : "text-ink border-[color:var(--line)] hover:bg-[color:var(--canvas)] ")
      }
    >
      <Icon name={icon} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Zoom dock: fit / true-size controls floating on the stage
// ---------------------------------------------------------------------------

export function ZoomDock({
  mode,
  onChange,
  label,
  fitLabel,
  zoomInLabel,
  zoomOutLabel,
  ariaLabel,
}: {
  mode: "fit" | number;
  onChange: (next: "fit" | number) => void;
  label: string;
  fitLabel: string;
  zoomInLabel: string;
  zoomOutLabel: string;
  ariaLabel: string;
}) {
  const percent = typeof mode === "number" ? Math.round(mode * 100) : null;
  const step = (delta: number) => {
    const current = typeof mode === "number" ? mode : 1;
    onChange(Math.min(4, Math.max(0.2, Math.round((current + delta) * 100) / 100)));
  };
  return (
    <div
      className="flex items-center gap-1 rounded-full border px-1.5 py-1 shadow-soft no-print"
      style={{ background: "var(--surface)", borderColor: "var(--line)" }}
      aria-label={ariaLabel}
    >
      <button type="button" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[color:var(--canvas)]" aria-label={zoomOutLabel} title={zoomOutLabel} onClick={() => step(-0.1)}>
        <Icon name="minus" size="sm" />
      </button>
      <span className="num text-xs w-12 text-center tabular-nums">{percent !== null ? percent + "%" : label}</span>
      <button type="button" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[color:var(--canvas)]" aria-label={zoomInLabel} title={zoomInLabel} onClick={() => step(0.1)}>
        <Icon name="plus" size="sm" />
      </button>
      <span className="w-px h-5 mx-0.5" style={{ background: "var(--line)" }} />
      <button
        type="button"
        onClick={() => onChange("fit")}
        className={"px-2.5 h-8 rounded-full text-xs font-medium transition-snappy " + (mode === "fit" ? "bg-[color:var(--brand)] text-white" : "hover:bg-[color:var(--canvas)]")}
      >
        {fitLabel}
      </button>
      <button
        type="button"
        onClick={() => onChange(1)}
        className={"px-2.5 h-8 rounded-full text-xs font-medium transition-snappy " + (mode === 1 ? "bg-[color:var(--brand)] text-white" : "hover:bg-[color:var(--canvas)]")}
      >
        100%
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Resize handle: 10px visual dot with a 24px+ touch target
// ---------------------------------------------------------------------------

export function HandleDot({
  handle,
  onPointerDown,
  label,
}: {
  handle: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  label: string;
}) {
  const position: Record<string, string> = {
    nw: "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
    n: "left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize",
    ne: "right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
    e: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
    se: "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
    s: "left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-ns-resize",
    sw: "left-0 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
    w: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={onPointerDown}
      className={"absolute w-6 h-6 lg:w-3 lg:h-3 flex items-center justify-center rounded-full no-print " + position[handle]}
      style={{ touchAction: "none" }}
    >
      <span className="w-2.5 h-2.5 lg:w-[9px] lg:h-[9px] rounded-[3px] border-2 border-white shadow-sm" style={{ background: "var(--brand)" }} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Bottom sheet (mobile pattern) + fixed mobile action bar
// ---------------------------------------------------------------------------

export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="lg:hidden no-print">
      <div className="fixed inset-0 z-[90] bg-black/30" onClick={onClose} aria-hidden="true" />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="fixed inset-x-0 bottom-0 z-[95] rounded-t-2xl border-t shadow-float max-h-[76vh] overflow-y-auto overscroll-contain"
        style={{ background: "var(--surface)", borderColor: "var(--line)" }}
      >
        <div className="sticky top-0 z-10 px-4 pt-2.5 pb-2" style={{ background: "var(--surface)" }}>
          <div className="w-10 h-1 rounded-full mx-auto mb-2" style={{ background: "var(--line)" }} />
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{title}</h2>
            <button type="button" className="btn btn-ghost !px-2 !py-1.5 text-xs" onClick={onClose} aria-label={title}>
              <Icon name="xmark" />
            </button>
          </div>
        </div>
        <div className="px-3 pb-6">{children}</div>
      </div>
    </div>
  );
}

export function MobileActionBar({
  onAdd,
  onFrame,
  onObject,
  onLayers,
  onPrint,
  labels,
  disabled,
}: {
  onAdd: () => void;
  onFrame: () => void;
  onObject: () => void;
  onLayers: () => void;
  onPrint: () => void;
  labels: { add: string; frame: string; object: string; layers: string; print: string };
  disabled: boolean;
}) {
  const item = (icon: string, label: string, onClick: () => void, primary = false) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 min-h-[52px] transition-snappy active:scale-[0.97] disabled:opacity-40"
      style={primary ? { background: "var(--brand)", color: "#fff" } : undefined}
    >
      <Icon name={icon} />
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  );
  return (
    <nav
      className="lg:hidden fixed inset-x-0 bottom-0 z-[80] grid grid-cols-5 gap-1 px-2 pt-1.5 no-print border-t"
      style={{
        background: "var(--surface)",
        borderColor: "var(--line)",
        paddingBottom: "calc(6px + env(safe-area-inset-bottom))",
      }}
      aria-label={labels.print}
    >
      {item("plus", labels.add, onAdd)}
      {item("frame", labels.frame, onFrame)}
      {item("expand", labels.object, onObject)}
      {item("object-group", labels.layers, onLayers)}
      {item("print", labels.print, onPrint, true)}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Number field (mm) with unit suffix
// ---------------------------------------------------------------------------

export function NumberField({ label, value, step, suffix, onChange }: {
  label: string;
  value: number;
  step: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="label block mb-1">{label}</span>
      <div className="relative">
        <input
          type="number"
          min="0"
          step={step}
          value={Number(value.toFixed(2))}
          onChange={(event) => {
            const raw = event.target.value;
            if (raw !== "" && Number.isFinite(Number(raw))) onChange(Number(raw));
          }}
          className="input num !pr-7"
        />
        {suffix
          ? <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted">{suffix}</span>
          : <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted">mm</span>}
      </div>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Context menu row
// ---------------------------------------------------------------------------

export function ContextAction({ label, icon, onClick, danger = false }: {
  label: string;
  icon: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={"w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-snappy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand)] " + (danger ? "text-red-700 hover:bg-red-50" : "hover:bg-[color:var(--canvas)]")}
      onClick={onClick}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}
