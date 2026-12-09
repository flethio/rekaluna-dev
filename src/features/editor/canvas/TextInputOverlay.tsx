import type { CSSProperties, KeyboardEvent } from "react";
import type { TextElement } from "../doc/types";
import { useEditor } from "../engine/context";
import { useEditorCopy } from "../ui/copy";

export function TextInputOverlay({ element, zoom }: { element: TextElement; zoom: number }) {
  const editor = useEditor();
  const c = useEditorCopy();
  const style: CSSProperties = {
    left: element.x * zoom,
    top: element.y * zoom,
    width: element.w * zoom,
    minHeight: Math.max(element.h * zoom, element.fontSize * zoom * 1.25),
    transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
    fontFamily: `"${element.fontFamily}", Arial, sans-serif`,
    fontSize: element.fontSize * zoom,
    fontWeight: element.fontWeight,
    fontStyle: element.italic ? "italic" : "normal",
    lineHeight: element.fontSize * element.lineHeight * zoom + "px",
    letterSpacing: (element.letterSpacing / 1000) * element.fontSize * zoom + "px",
    textAlign: element.align === "justify" ? "left" : element.align,
    textTransform: element.uppercase ? "uppercase" : "none",
    color: element.color,
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    const modifier = event.metaKey || event.ctrlKey;
    if (modifier && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) editor.redo(); else editor.undo();
    }
  };
  return (
    <textarea
      className="editor-text-input"
      data-editor-overlay
      autoFocus
      aria-label={c("text")}
      spellCheck
      value={element.text}
      style={style}
      onPointerDown={(event) => event.stopPropagation()}
      onChange={(event) => editor.update(element.id, { text: event.target.value })}
      onKeyDown={onKeyDown}
      onBlur={() => editor.ui.set({ editingTextId: null })}
    />
  );
}
