import { useMemo, useState } from "react";
import { useEditor, useDoc, useUI } from "../engine/context";
import { ElementView } from "../render/ElementView";
import { RenderContext } from "../render/RenderContext";
import { Icon } from "../../../lib/icons";
import { useEditorCopy } from "../ui/copy";
import { describeElement } from "../engine/session";

export function LayersPanel() {
  const editor = useEditor();
  const c = useEditorCopy();
  const pageId = useUI((state) => state.activePageId);
  const selection = useUI((state) => state.selection);
  const page = useDoc((snapshot) => (pageId ? snapshot.pages[pageId] : undefined));
  const elements = useDoc((snapshot) => snapshot.elements);
  const [drag, setDrag] = useState<{ id: string; over: number; side: "above" | "below" } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const ordered = page ? [...page.elementIds].reverse() : [];
  const env = useMemo(() => ({
    assetUrl: (id: string | null | undefined) => editor.doc.assetUrl(id),
    assetSize: () => undefined,
    fontsVersion: 0,
    mode: "thumb" as const,
    idPrefix: "layer-preview-",
  }), [editor]);

  if (!page || ordered.length === 0) return <div className="editor-panel-empty">{c("noneSelected")}</div>;

  return (
    <RenderContext.Provider value={env}>
      <div className="editor-layer-list">
        <p className="editor-panel-hint">Top of the list prints in front. Drag to reorder layers.</p>
        {ordered.map((id, index) => {
          const element = elements[id];
          if (!element) return null;
          const selected = selection.includes(id);
          return (
            <div
              key={id}
              className={`editor-layer-row ${selected ? "is-selected" : ""} ${drag?.id === id ? "is-dragging" : ""} ${drag?.over === index && drag.id !== id ? `drop-${drag.side}` : ""}`}
              draggable
              onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; setDrag({ id, over: index, side: "above" }); }}
              onDragOver={(event) => {
                event.preventDefault();
                if (!drag) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const side = event.clientY < rect.top + rect.height / 2 ? "above" : "below";
                if (drag.over !== index || drag.side !== side) setDrag({ ...drag, over: index, side });
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (!drag) return;
                const stackIndex = ordered.length - 1 - drag.over;
                let targetIndex = drag.side === "above" ? stackIndex + 1 : stackIndex;
                if (page.elementIds.indexOf(drag.id) < targetIndex) targetIndex -= 1;
                editor.doc.setPageOrderForElement(drag.id, Math.max(0, targetIndex));
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              onClick={(event) => editor.select([id], { additive: event.shiftKey })}
              onDoubleClick={() => setRenaming(id)}
            >
              <div className="editor-layer-preview">
                <svg viewBox={`${element.x - 4} ${element.y - 4} ${element.w + 8} ${element.h + 8}`} role="img" aria-label={describeElement(element)}>
                  <ElementView el={{ ...element, hidden: false }} />
                </svg>
              </div>
              {renaming === id ? (
                <input
                  className="editor-layer-name editor-input"
                  autoFocus
                  defaultValue={describeElement(element)}
                  onBlur={(event) => { editor.update(id, { name: event.target.value.trim() || undefined }); setRenaming(null); }}
                  onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Enter") (event.target as HTMLInputElement).blur(); if (event.key === "Escape") setRenaming(null); }}
                />
              ) : <span className="editor-layer-name" title={describeElement(element)}>{describeElement(element)}{element.locked ? " · locked" : ""}{element.hidden ? " · hidden" : ""}</span>}
              <button type="button" className={`editor-icon-button editor-layer-action ${element.locked ? "is-active" : ""}`} title={element.locked ? c("unlock") : c("lock")} aria-label={element.locked ? c("unlock") : c("lock")} onClick={(event) => { event.stopPropagation(); editor.toggleLock(id); }}><Icon name={element.locked ? "shield" : "object-group"} /></button>
              <button type="button" className={`editor-icon-button editor-layer-action ${element.hidden ? "is-active" : ""}`} title={element.hidden ? c("show") : c("hide")} aria-label={element.hidden ? c("show") : c("hide")} onClick={(event) => { event.stopPropagation(); editor.update(id, { hidden: !element.hidden }); }}><Icon name={element.hidden ? "eye-slash" : "eye"} /></button>
            </div>
          );
        })}
      </div>
    </RenderContext.Provider>
  );
}
