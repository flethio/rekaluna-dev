import { useEditor, useDoc, useUI } from "../engine/context";
import { Icon } from "../../../lib/icons";
import { useEditorCopy } from "./copy";
import { pxToMm, roundTo } from "../print/units";

export function ContextToolbar() {
  const editor = useEditor();
  const c = useEditorCopy();
  const selection = useUI((state) => state.selection);
  const cropId = useUI((state) => state.cropId);
  const pageId = useUI((state) => state.activePageId);
  const pageOrder = useDoc((snapshot) => snapshot.pageOrder);
  const meta = useDoc((snapshot) => snapshot.meta);
  const elements = useDoc((snapshot) => snapshot.elements);
  const selected = selection.map((id) => elements[id]).filter(Boolean);
  const pageIndex = pageOrder.indexOf(pageId ?? "") + 1;
  const one = selected.length === 1 ? selected[0] : null;

  return (
    <div className="editor-context-toolbar">
      <div className="editor-context-summary">
        {cropId ? <><Icon name="crop" /> {c("cropHint")}</> : selected.length ? <><Icon name="edit" /> {selected.length > 1 ? `${selected.length} selected` : one?.name ?? (one?.type === "image" ? c("photo") : one?.type === "text" ? c("text") : c("selectedObject"))}</> : <><Icon name="file-pdf" /> {pageIndex}/{pageOrder.length} · {roundTo(pxToMm(meta.width), 1)} × {roundTo(pxToMm(meta.height), 1)} mm</>}
      </div>
      <div className="editor-context-actions">
        {cropId ? <button className="editor-context-button editor-context-primary" onClick={() => editor.ui.set({ cropId: null })}><Icon name="check" /> {c("cropDone")}</button> : null}
        {one?.type === "image" && one.assetId ? <>
          <button className="editor-context-button" onClick={() => editor.ui.set({ cropId: one.id })}><Icon name="crop" /> {c("crop")}</button>
          <button className={`editor-context-button ${one.fit === "contain" ? "is-active" : ""}`} onClick={() => editor.fitSelectedImage("contain")}>{c("fit")}</button>
          <button className={`editor-context-button ${one.fit !== "contain" ? "is-active" : ""}`} onClick={() => editor.fitSelectedImage("cover")}>{c("fill")}</button>
        </> : null}
        {one?.type === "text" ? <button className="editor-context-button" onClick={() => editor.ui.set({ editingTextId: one.id })}><Icon name="edit" /> {c("text")}</button> : null}
        {selected.length ? <>
          <button className="editor-context-button" onClick={() => editor.toggleLock()}><Icon name={selected.every((element) => element.locked) ? "shield" : "object-group"} /> {selected.every((element) => element.locked) ? c("unlock") : c("lock")}</button>
          <button className="editor-context-button" onClick={() => editor.reorder("forward")} title={c("moveFront")}><Icon name="chevron-up" /></button>
          <button className="editor-context-button" onClick={() => editor.reorder("backward")} title={c("moveBack")}><Icon name="chevron-down" /></button>
          <button className="editor-context-button" onClick={() => editor.duplicateSelected()} title={c("duplicate")}><Icon name="copy" /></button>
          <button className="editor-context-button editor-delete-context" onClick={() => editor.deleteSelected()} title={c("delete")}><Icon name="trash" /></button>
        </> : null}
        <button className="editor-context-button editor-mobile-properties" onClick={() => editor.ui.set({ mobilePanelOpen: !editor.state.mobilePanelOpen, inspectorTab: "page" })}><Icon name="sliders" /> {c("properties")}</button>
      </div>
    </div>
  );
}
