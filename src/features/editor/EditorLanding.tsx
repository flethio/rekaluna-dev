import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../lib/icons";
import { PRINT_FORMATS, type PrintFormat } from "./doc/formats";
import { createDesign, deleteDesign, listDesigns, type DesignEntry } from "./io/designs";
import { takeEditorTransfer, stageEditorTransfer } from "./io/transfer";
import { useEditorCopy } from "./ui/copy";
import { pxToMm, roundTo } from "./print/units";

export default function EditorLanding() {
  const c = useEditorCopy();
  const navigate = useNavigate();
  const [designs, setDesigns] = useState<DesignEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [width, setWidth] = useState("210");
  const [height, setHeight] = useState("297");
  const [customError, setCustomError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setDesigns(await listDesigns());
    } catch {
      setDesigns([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    const images = takeEditorTransfer();
    if (!images.length) return;
    let live = true;
    setCreating(true);
    void createDesign({ format: PRINT_FORMATS.find((format) => format.id === "a4")!, title: "Quick Print · Edited" })
      .then((id) => {
        if (!live) return;
        stageEditorTransfer(id, images);
        navigate(`/editor/${id}`, { replace: true });
      })
      .catch(() => setCustomError(c("saveFailed")))
      .finally(() => live && setCreating(false));
    return () => { live = false; };
  }, [c, navigate]);

  const createFromFormat = async (format: PrintFormat) => {
    setCreating(true);
    try {
      const id = await createDesign({ format });
      navigate(`/editor/${id}`);
    } catch {
      setCustomError(c("saveFailed"));
    } finally {
      setCreating(false);
    }
  };

  const createCustom = async () => {
    const w = Number(width);
    const h = Number(height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 20 || h < 20 || w > 2000 || h > 2000) {
      setCustomError(c("customInvalid"));
      return;
    }
    setCreating(true);
    setCustomError("");
    try {
      const id = await createDesign({ widthMm: w, heightMm: h, title: `Custom ${roundTo(w, 1)} × ${roundTo(h, 1)} mm` });
      navigate(`/editor/${id}`);
    } catch {
      setCustomError(c("saveFailed"));
    } finally {
      setCreating(false);
    }
  };

  const removeDesign = async (entry: DesignEntry) => {
    if (!window.confirm(c("deleteConfirm"))) return;
    await deleteDesign(entry.id).catch(() => {});
    await refresh();
  };

  return (
    <main className="design-editor design-editor-landing">
      <header className="editor-landing-top">
        <button className="editor-quiet-button" onClick={() => navigate("/")}><Icon name="chevron-left" /> {c("back")}</button>
        <div className="editor-local-badge"><span />{c("local")}</div>
      </header>

      <section className="editor-landing-hero">
        <div className="editor-brand-mark"><Icon name="print" /></div>
        <p className="editor-eyebrow">Rekaluna</p>
        <h1>{c("newDesign")}</h1>
        <p>{c("localWarning")}</p>
      </section>

      <section className="editor-format-section">
        <div className="editor-section-heading"><h2>{c("paper")}</h2><span>{c("orientation")}: {c("portrait")}</span></div>
        <div className="editor-format-grid">
          {PRINT_FORMATS.map((format) => (
            <button key={format.id} className="editor-format-card" disabled={creating} onClick={() => void createFromFormat(format)}>
              <span className="editor-format-paper" style={{ aspectRatio: `${format.widthMm}/${format.heightMm}` }} />
              <span className="editor-format-name">{format.label}</span>
              <span className="editor-format-size">{format.widthMm} × {format.heightMm} {c("mm")}</span>
            </button>
          ))}
          <button className="editor-format-card editor-format-custom" disabled={creating} onClick={() => { setCustomOpen(true); setCustomError(""); }}>
            <span className="editor-format-custom-icon"><Icon name="plus" /></span>
            <span className="editor-format-name">{c("custom")}</span>
            <span className="editor-format-size">20–2000 mm</span>
          </button>
        </div>
      </section>

      <section className="editor-recent-section">
        <div className="editor-section-heading"><h2>{c("recent")}</h2>{loading ? <span className="editor-muted">…</span> : null}</div>
        {!designs.length ? <p className="editor-empty-note">{c("emptyRecent")}</p> : (
          <div className="editor-recent-list">
            {designs.map((entry) => (
              <article className="editor-recent-row" key={entry.id}>
                <button className="editor-recent-open" onClick={() => navigate(`/editor/${entry.id}`)}>
                  <span className="editor-recent-thumb"><span style={{ aspectRatio: `${entry.width}/${entry.height}` }} /></span>
                  <span className="editor-recent-copy"><strong>{entry.title}</strong><small>{roundTo(pxToMm(entry.width), 1)} × {roundTo(pxToMm(entry.height), 1)} mm · {entry.pageCount} {c("pages").toLowerCase()}</small></span>
                  <Icon name="chevron-right" />
                </button>
                <button className="editor-icon-button editor-delete-recent" aria-label={c("deleteDesign")} title={c("deleteDesign")} onClick={() => void removeDesign(entry)}><Icon name="trash" /></button>
              </article>
            ))}
          </div>
        )}
      </section>

      {creating ? <div className="editor-landing-loading" role="status">{c("loading")}</div> : null}
      {customOpen ? (
        <div className="editor-modal-backdrop" role="presentation" onPointerDown={(event) => event.target === event.currentTarget && setCustomOpen(false)}>
          <section className="editor-dialog editor-custom-dialog" role="dialog" aria-modal="true" aria-labelledby="custom-size-title">
            <div className="editor-dialog-heading"><h2 id="custom-size-title">{c("custom")}</h2><button className="editor-icon-button" onClick={() => setCustomOpen(false)} aria-label={c("close")}><Icon name="xmark" /></button></div>
            <div className="editor-size-fields">
              <label>{c("width")} ({c("mm")})<input type="number" min="20" max="2000" step="0.1" value={width} onChange={(event) => setWidth(event.target.value)} /></label>
              <label>{c("height")} ({c("mm")})<input type="number" min="20" max="2000" step="0.1" value={height} onChange={(event) => setHeight(event.target.value)} /></label>
            </div>
            {customError ? <p className="editor-error">{customError}</p> : null}
            <div className="editor-dialog-actions"><button className="editor-button" onClick={() => setCustomOpen(false)}>{c("cancel")}</button><button className="editor-button editor-button-primary" disabled={creating} onClick={() => void createCustom()}>{c("create")}</button></div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
