// Shared keyboard shortcuts for the print tools. Deliberately small: every
// shortcut here is documented in docs/pintas.md — keep the two in sync.

import { useEffect, useRef } from "react";

export interface ToolShortcutHandlers {
  onPrint?: () => void;
  onSave?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  /** When false, shortcuts are ignored (e.g. while a sub-tool overlay is open). */
  enabled?: boolean;
}

export function useToolShortcuts(handlers: ToolShortcutHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const current = ref.current;
      if (current.enabled === false) return;
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || event.altKey) return;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT"
        || target?.tagName === "TEXTAREA"
        || target?.tagName === "SELECT"
        || !!target?.isContentEditable;

      if (key === "p") {
        event.preventDefault();
        current.onPrint?.();
      } else if (key === "s") {
        event.preventDefault();
        current.onSave?.();
      } else if (key === "z" && !event.shiftKey) {
        if (typing) return; // keep native text undo
        event.preventDefault();
        current.onUndo?.();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        if (typing) return;
        event.preventDefault();
        current.onRedo?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
