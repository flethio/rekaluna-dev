import { useMemo, useState } from "react";
import { useEditor, useDoc, useUI } from "../engine/context";
import { PageView } from "../render/PageView";
import { RenderContext } from "../render/RenderContext";
import { Icon } from "../../../lib/icons";
import { useEditorCopy } from "../ui/copy";

export function PageStrip() {
  const editor = useEditor();
  const c = useEditorCopy();
  const order = useDoc((snapshot) => snapshot.pageOrder);
  const pages = useDoc((snapshot) => snapshot.pages);
  const elements = useDoc((snapshot) => snapshot.elements);
  const meta = useDoc((snapshot) => snapshot.meta);
  const active = useUI((state) => state.activePageId);
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const height = 58;
  const scale = Math.min(height / meta.height, 132 / meta.width);
  const width = Math.max(28, meta.width * scale);
  const env = useMemo(() => ({
    assetUrl: (id: string | null | undefined) => editor.doc.assetUrl(id),
    assetSize: () => undefined,
    fontsVersion: 0,
    mode: "thumb" as const,
    idPrefix: "page-strip-",
  }), [editor]);

  return (
    <div className="editor-page-strip" aria-label={c("pages")}>
      <RenderContext.Provider value={env}>
        {order.map((id, index) => {
          const page = pages[id];
          if (!page) return null;
          return (
            <button
              key={id}
              type="button"
              className={`editor-page-thumb ${id === active ? "is-active" : ""} ${drag?.over === index && drag.id !== id ? "is-drop-target" : ""}`}
              style={{ width, height }}
              draggable
              aria-label={`${c("page")} ${index + 1}`}
              aria-current={id === active ? "page" : undefined}
              onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; setDrag({ id, over: index }); }}
              onDragOver={(event) => { event.preventDefault(); if (drag) setDrag({ ...drag, over: index }); }}
              onDrop={(event) => { event.preventDefault(); if (drag) editor.doc.movePage(drag.id, index); setDrag(null); }}
              onDragEnd={() => setDrag(null)}
              onClick={() => editor.setActivePage(id)}
            >
              <PageView page={page} elements={elements} width={meta.width} height={meta.height} displayWidth="100%" displayHeight="100%" />
              <span>{index + 1}</span>
            </button>
          );
        })}
      </RenderContext.Provider>
      <div className="editor-page-strip-actions">
        <button className="editor-icon-button" title={c("addPage")} aria-label={c("addPage")} onClick={() => editor.addPage()}><Icon name="plus" /></button>
        <button className="editor-icon-button" title={c("duplicatePage")} aria-label={c("duplicatePage")} onClick={() => editor.duplicatePage()}><Icon name="copy" /></button>
        <button className="editor-icon-button" title={c("deletePage")} aria-label={c("deletePage")} disabled={order.length <= 1} onClick={() => editor.deletePage()}><Icon name="trash" /></button>
      </div>
    </div>
  );
}
