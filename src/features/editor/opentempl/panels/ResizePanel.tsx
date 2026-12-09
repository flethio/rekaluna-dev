import { useEffect, useState } from 'react';
import { useEditor } from '../editor/Editor';
import { useDoc } from '../editor/hooks';
import { FORMATS } from '../doc/formats';
import type { Asset } from '../doc/types';
import { Section } from './controls';
import { Icon } from '../ui/icons';
import { createDesign } from '../io/designs';
import { navigate } from '../App';
import { resizeSnapshot, type ResizeAnchor, type ResizeMode } from './resizeModel';

const ANCHORS: { name: string; x: number; y: number }[] = [
  { name: 'Top left', x: 0, y: 0 },
  { name: 'Top centre', x: 0.5, y: 0 },
  { name: 'Top right', x: 1, y: 0 },
  { name: 'Middle left', x: 0, y: 0.5 },
  { name: 'Centre', x: 0.5, y: 0.5 },
  { name: 'Middle right', x: 1, y: 0.5 },
  { name: 'Bottom left', x: 0, y: 1 },
  { name: 'Bottom centre', x: 0.5, y: 1 },
  { name: 'Bottom right', x: 1, y: 1 },
];

export default function ResizePanel() {
  const editor = useEditor();
  const meta = useDoc((s) => s.meta);
  const [w, setW] = useState(meta.width);
  const [h, setH] = useState(meta.height);
  const [picked, setPicked] = useState<string | null>(meta.formatId ?? null);
  const [mode, setMode] = useState<ResizeMode>('fit');
  const [anchor, setAnchor] = useState<ResizeAnchor>({ x: 0.5, y: 0.5 });
  const groups = [...new Set(FORMATS.map((f) => f.group))];

  useEffect(() => {
    setW(meta.width);
    setH(meta.height);
    setPicked(meta.formatId ?? null);
  }, [meta.width, meta.height, meta.formatId]);

  const run = async (copy: boolean) => {
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 16 || h < 16 || w > 12000 || h > 12000) {
      return editor.toast('Pick a size between 16 and 12,000 px');
    }
    const width = Math.round(w);
    const height = Math.round(h);
    const format = FORMATS.find((item) => item.id === picked);
    const snap = resizeSnapshot(
      editor.doc.toSnapshot(),
      width,
      height,
      (id) => editor.doc.getAsset(id),
      mode,
      anchor,
    );
    const metaPatch = {
      width: snap.meta.width,
      height: snap.meta.height,
      unit: format?.unit ?? 'px',
      formatId: picked ?? undefined,
    } as const;

    if (copy) {
      const assets: Asset[] = editor.doc.listAssets();
      const id = await createDesign({
        snapshot: {
          ...snap,
          meta: {
            ...snap.meta,
            ...metaPatch,
            title: `${meta.title} ${width}×${height}`,
          },
        },
        assets,
      });
      navigate(`/d/${id}`);
      return;
    }

    editor.doc.transact(() => {
      editor.doc.setMeta(metaPatch);
      editor.doc.updateElements(snap.elements);
    });
    window.dispatchEvent(new Event('tavla:fit'));
    editor.refitAllText();
    editor.toast(`Resized to ${width} × ${height}`);
  };

  const changeWidth = (value: number) => {
    setW(value);
    setPicked(null);
  };
  const changeHeight = (value: number) => {
    setH(value);
    setPicked(null);
  };

  return (
    <>
      <div className="row">
        <label className="field" style={{ flex: 1 }}>
          <span className="muted">W</span>
          <input type="number" min={16} max={12000} step={1} value={w} onChange={(e) => changeWidth(Number(e.target.value) || 0)} onKeyDown={(e) => e.stopPropagation()} aria-label="Width in pixels" />
        </label>
        <button className="icon-btn" title="Swap width and height" aria-label="Swap width and height" onClick={() => { setW(h); setH(w); setPicked(null); }}>
          <Icon name="shuffle" />
        </button>
        <label className="field" style={{ flex: 1 }}>
          <span className="muted">H</span>
          <input type="number" min={16} max={12000} step={1} value={h} onChange={(e) => changeHeight(Number(e.target.value) || 0)} onKeyDown={(e) => e.stopPropagation()} aria-label="Height in pixels" />
        </label>
      </div>

      <div style={{ marginTop: 12 }}>
        <div className="muted small" style={{ marginBottom: 6 }}>Content resizing</div>
        <div className="grid-2">
          <button className={`btn ${mode === 'fit' ? 'btn-primary' : 'btn-outline'}`} aria-pressed={mode === 'fit'} onClick={() => setMode('fit')}>
            <Icon name="fit" /> Fit proportions
          </button>
          <button className={`btn ${mode === 'stretch' ? 'btn-primary' : 'btn-outline'}`} aria-pressed={mode === 'stretch'} onClick={() => setMode('stretch')}>
            <Icon name="resize" /> Stretch
          </button>
        </div>
        <p className="muted small" style={{ margin: '6px 0 0' }}>
          {mode === 'fit'
            ? 'Keep element proportions; choose where extra space sits.'
            : 'Fill the new page by scaling width and height independently.'}
        </p>
      </div>

      {mode === 'fit' ? (
        <div className="resize-anchor-wrap">
          <span className="muted small">Anchor fitted content</span>
          <div className="resize-anchor-grid" role="group" aria-label="Fitted content anchor">
            {ANCHORS.map((item) => {
              const active = anchor.x === item.x && anchor.y === item.y;
              return (
                <button
                  key={item.name}
                  type="button"
                  className={`resize-anchor ${active ? 'is-active' : ''}`}
                  title={item.name}
                  aria-label={item.name}
                  aria-pressed={active}
                  onClick={() => setAnchor(item)}
                >
                  <span />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="grid-2" style={{ marginTop: 12 }}>
        <button className="btn btn-outline" onClick={() => void run(false)}>
          Resize this design
        </button>
        <button className="btn btn-primary" onClick={() => void run(true)}>
          Copy and resize
        </button>
      </div>
      {groups.map((g) => (
        <Section key={g} title={g}>
          {FORMATS.filter((f) => f.group === g).map((f) => (
            <button
              key={f.id}
              title={f.note}
              className="menu-item"
              aria-pressed={picked === f.id}
              style={{ height: 40, background: picked === f.id ? 'var(--cobalt-soft)' : undefined }}
              onClick={() => {
                setW(f.width);
                setH(f.height);
                setPicked(f.id);
              }}
            >
              <span style={{ width: 26, display: 'grid', placeItems: 'center' }}>
                <span style={{ width: (f.width / Math.max(f.width, f.height)) * 20, height: (f.height / Math.max(f.width, f.height)) * 20, boxShadow: 'inset 0 0 0 1.5px var(--ink)', borderRadius: 2 }} />
              </span>
              <span style={{ flex: 1 }}>{f.name}</span>
              <span className="kbd tabular">{Math.round(f.width)} × {Math.round(f.height)} px</span>
            </button>
          ))}
        </Section>
      ))}
    </>
  );
}
