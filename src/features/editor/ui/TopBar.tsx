import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useEditor, useDoc, useUI } from "../engine/context";
import { Icon } from "../../../lib/icons";
import { useEditorCopy } from "./copy";
import { exportPdf, exportRaster, printDesign } from "../export/exporters";
import { downloadDesignJson, loadDesignFile } from "../io/import";
import { createDesign } from "../io/designs";
import { pxToMm, roundTo } from "../print/units";

export function TopBar() {
  const editor = useEditor();
  const c = useEditorCopy();
  const navigate = useNavigate();
  const title = useDoc((snapshot) => snapshot.meta.title);
  const size = useDoc((snapshot) => ({ width: snapshot.meta.width, height: snapshot.meta.height }));
  const order = useDoc((snapshot) => snapshot.pageOrder);
  const dirty = useUI((state) => state.dirty);
  const pageId = useUI((state) => state.activePageId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [status, setStatus] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  const displayTitle = title || c("untitled");
  const activePage = Math.max(0, order.indexOf(pageId ?? "")) + 1;

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    try { await action(); }
    catch (error) { setStatus(error instanceof Error ? error.message : "The operation failed."); }
    finally { setBusy(false); }
  };

  const exportFile = (format: "png" | "jpg") => run(async () => {
    const id = pageId ?? order[0];
    if (!id) throw new Error("This design has no pages to export.");
    await exportRaster(editor.doc, editor.doc.snapshot, id, { format, dpi: 300, includeBleed: true });
    setStatus(format.toUpperCase() + " is ready. Check the download list.");
  });

  const doPdf = () => run(async () => {
    const result = await exportPdf(editor.doc, editor.doc.snapshot, { dpi: 300, includeBleed: true });
    setStatus(result.reducedResolution ? "PDF downloaded. Raster resolution was reduced to fit browser memory limits." : "PDF downloaded.");
  });

  const doPrint = () => run(async () => {
    const id = pageId ?? order[0];
    await printDesign(editor.doc, editor.doc.snapshot, id ? [id] : []);
  });

  const doSaveAs = () => run(async () => {
    const name = window.prompt(c("designName"), `${displayTitle} copy`);
    if (name === null) return;
    const assets = editor.doc.listAssets();
    const id = await createDesign({ snapshot: editor.doc.toSnapshot(), assets, title: name.trim() || `${displayTitle} copy` });
    navigate(`/editor/${id}`);
  });

  const doImport = () => fileRef.current?.click();
  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await run(async () => {
      await loadDesignFile(file, editor);
      setStatus(file.type.startsWith("image/") ? "Image added to this page." : "Project loaded into this design.");
    });
  };

  useEffect(() => {
    if (renaming) {
      titleRef.current?.focus();
      titleRef.current?.select();
    }
  }, [renaming]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => { if (!(event.target as HTMLElement).closest(".editor-more-menu")) setMenuOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  useEffect(() => {
    const print = () => { void doPrint(); };
    const open = () => doImport();
    const save = () => setStatus(c("saveNotice"));
    window.addEventListener("rekaluna:editor-print", print);
    window.addEventListener("rekaluna:editor-open-file", open);
    window.addEventListener("rekaluna:editor-save", save);
    return () => {
      window.removeEventListener("rekaluna:editor-print", print);
      window.removeEventListener("rekaluna:editor-open-file", open);
      window.removeEventListener("rekaluna:editor-save", save);
    };
  });

  const onTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") {
      editor.updateTitle(title);
      setRenaming(false);
    }
    event.stopPropagation();
  };

  const menuAction = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  return (
    <header className="editor-topbar">
      <div className="editor-topbar-leading">
        <button className="editor-back-button" onClick={() => navigate("/editor")} aria-label={c("allDesigns")} title={c("allDesigns")}><Icon name="chevron-left" /><span>{c("backToDesigns")}</span></button>
        <div className="editor-topbar-divider" />
        <div className="editor-brand-mark" aria-hidden="true"><span /></div>
        {renaming ? (
          <input
            ref={titleRef}
            className="editor-title-input"
            aria-label={c("designName")}
            value={title}
            onChange={(event) => editor.updateTitle(event.target.value)}
            onBlur={() => setRenaming(false)}
            onKeyDown={onTitleKeyDown}
          />
        ) : (
          <button className="editor-document-title" onClick={() => setRenaming(true)} aria-label={c("rename")}>
            <span>{displayTitle}</span><Icon name="edit" />
          </button>
        )}
        <span className={`editor-save-indicator ${dirty ? "is-dirty" : ""}`} title={dirty ? c("unsavedChanges") : c("saved")}>{dirty ? <Icon name="cloud-off" /> : <Icon name="check" />}</span>
      </div>
      <div className="editor-topbar-details">{roundTo(pxToMm(size.width), 1)} × {roundTo(pxToMm(size.height), 1)} mm <span /> {c("page")} {activePage} / {order.length}</div>
      <div className="editor-topbar-actions">
        <button className="editor-topbar-icon-button editor-undo-button" title={c("undo")} aria-label={c("undo")} onClick={() => editor.undo()} disabled={!editor.undoAvailable()}><Icon name="undo" /></button>
        <button className="editor-topbar-icon-button editor-redo-button" title={c("redo")} aria-label={c("redo")} onClick={() => editor.redo()} disabled={!editor.redoAvailable()}><Icon name="redo" /></button>
        <span className="editor-topbar-divider" />
        <input ref={fileRef} className="editor-visually-hidden" type="file" accept="application/json,.json,image/*" onChange={onImport} />
        <button className="editor-secondary-button editor-import-button" onClick={doImport} disabled={busy}><Icon name="upload" /><span>{c("openFile")}</span></button>
        <div className="editor-more-menu">
          <button className={`editor-topbar-icon-button ${menuOpen ? "is-active" : ""}`} aria-label={c("moreActions")} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name="ellipsis" /></button>
          {menuOpen ? <div className="editor-menu-popover">
            <button onClick={() => menuAction(() => downloadDesignJson(editor.doc))}><Icon name="download" />{c("downloadProject")}</button>
            <button onClick={() => menuAction(() => { void doSaveAs(); })}><Icon name="save" />{c("saveAs")}</button>
            <span className="editor-menu-divider" />
            <button onClick={() => menuAction(() => { void exportFile("png"); })}><Icon name="image" />{c("exportPng")}</button>
            <button onClick={() => menuAction(() => { void exportFile("jpg"); })}><Icon name="image" />{c("exportJpg")}</button>
            <button onClick={() => menuAction(() => { void doPdf(); })}><Icon name="file-pdf" />{c("exportPdf")}</button>
            <button onClick={() => menuAction(() => { void doPrint(); })}><Icon name="print" />{c("printPage")}</button>
            <span className="editor-menu-divider" />
            <button onClick={() => menuAction(() => { editor.clearSelection(); editor.ui.set({ inspectorTab: "layers", mobilePanelOpen: true }); })}><Icon name="layers" />{c("layers")}</button>
            <button onClick={() => menuAction(() => editor.addPage())}><Icon name="plus" />{c("addPage")}</button>
          </div> : null}
        </div>
        <button className="editor-primary-button" onClick={doPrint} disabled={busy}><Icon name="print" /><span>{busy ? c("working") : c("printPage")}</span></button>
      </div>
      {status ? <div className="editor-toast" role="status">{status}<button onClick={() => setStatus("")} aria-label={c("close")}><Icon name="xmark" /></button></div> : null}
    </header>
  );
}
