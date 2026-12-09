import { useEditor, useDoc, useUI } from "../engine/context";
import { Icon } from "../../../lib/icons";
import { useEditorCopy } from "./copy";

export function EditorStatusBar() {
  const editor = useEditor();
  const c = useEditorCopy();
  const zoom = useUI((state) => state.zoom);
  const snap = useUI((state) => state.snap);
  const activePage = useUI((state) => state.activePageId);
  const order = useDoc((snapshot) => snapshot.pageOrder);
  const pageNumber = Math.max(1, order.indexOf(activePage ?? "") + 1);
  const pageCount = order.length;
  const setZoom = (value: number) => editor.ui.set({ zoom: Math.max(0.08, Math.min(5, value)), autoFit: false });

  return (
    <footer className="editor-status-bar">
      <span className="editor-page-counter">{c("page")} {pageNumber} / {pageCount}</span>
      <button className={`editor-status-toggle ${snap ? "is-active" : ""}`} onClick={() => editor.ui.set({ snap: !snap })} aria-pressed={snap} title="Toggle smart alignment guides"><Icon name="object-group" /> <span>Snap</span></button>
      <span className="editor-status-spacer" />
      <button className="editor-icon-button" aria-label={c("zoomOut")} title={c("zoomOut")} onClick={() => setZoom(zoom / 1.15)}><Icon name="minus" /></button>
      <input className="editor-zoom-range" type="range" min="0.08" max="2.5" step="0.01" value={Math.min(2.5, zoom)} onChange={(event) => setZoom(Number(event.target.value))} aria-label={c("zoom")} />
      <span className="editor-zoom-label">{Math.round(zoom * 100)}%</span>
      <button className="editor-icon-button" aria-label={c("zoomIn")} title={c("zoomIn")} onClick={() => setZoom(zoom * 1.15)}><Icon name="plus" /></button>
      <button className="editor-icon-button editor-fit-button" aria-label={c("fitPage")} title={c("fitPage")} onClick={() => window.dispatchEvent(new Event("rekaluna:editor-fit"))}><Icon name="fit" /></button>
      <span className="editor-saved-status"><span />{c("saveNotice")}</span>
    </footer>
  );
}
