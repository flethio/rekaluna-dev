import { useState } from 'react';
import { useEditor } from '../editor/Editor';
import { SHAPE_KINDS, shapePath } from '../render/shapes';
import { addLibraryItem, dragProps, type LibraryItem } from './library';
import { Search, Section } from './controls';
import { makeChart, makeImage, makeLine, makeQr, makeShape, makeTable } from '../doc/factory';
import type { ChartElement, Element, LineElement, ShapeKind } from '../doc/types';
import { Icon } from '../ui/icons';
import { STICKERS } from './stickers';
import { REKALUNA_RED } from '../doc/colors';

// Collage layouts as fractions of a square: [x, y, w, h].
const GRIDS: [number, number, number, number][][] = [
  [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]],
  [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]],
  [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  [[0, 0, 0.62, 1], [0.62, 0, 0.38, 0.5], [0.62, 0.5, 0.38, 0.5]],
  [[0, 0, 1, 0.6], [0, 0.6, 0.333, 0.4], [0.333, 0.6, 0.334, 0.4], [0.667, 0.6, 0.333, 0.4]],
  [[0, 0, 0.333, 1], [0.333, 0, 0.334, 1], [0.667, 0, 0.333, 1]],
];

function gridElements(g: [number, number, number, number][]) {
  const S = 900;
  const gap = 12;
  const gid = Math.random().toString(36).slice(2, 10);
  return g.map(([x, y, w, h]) => makeImage({ x: x * S + gap / 2, y: y * S + gap / 2, w: w * S - gap, h: h * S - gap, groupId: gid, radius: 6 }));
}

// Device frames: plain shapes around a photo slot, grouped, so every part can
// be recoloured or resized. Drop a screenshot onto the screen to fill it.
type Device = 'phone' | 'tablet' | 'laptop' | 'browser';
const DEVICES: { id: Device; label: string }[] = [
  { id: 'phone', label: 'Phone' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'browser', label: 'Browser window' },
];

function deviceElements(d: Device): Element[] {
  const gid = Math.random().toString(36).slice(2, 10);
  const ink = { type: 'solid' as const, color: '#0B0B0D' };
  const g = <T extends Element>(e: T) => ({ ...e, groupId: gid, name: e.name });
  if (d === 'phone')
    return [
      g(makeShape('rect', { x: 0, y: 0, w: 400, h: 820, radius: 64, fill: ink, name: 'Phone' })),
      g(makeImage({ x: 18, y: 18, w: 364, h: 784, radius: 48, name: 'Screen' })),
      g(makeShape('pill', { x: 140, y: 34, w: 120, h: 32, fill: ink, name: 'Camera' })),
    ];
  if (d === 'tablet')
    return [
      g(makeShape('rect', { x: 0, y: 0, w: 900, h: 660, radius: 48, fill: ink, name: 'Tablet' })),
      g(makeImage({ x: 30, y: 30, w: 840, h: 600, radius: 20, name: 'Screen' })),
    ];
  if (d === 'laptop')
    return [
      g(makeShape('rect', { x: 80, y: 0, w: 900, h: 590, radius: 28, fill: ink, name: 'Lid' })),
      g(makeImage({ x: 104, y: 24, w: 852, h: 534, radius: 6, name: 'Screen' })),
      g(makeShape('rect', { x: 0, y: 590, w: 1060, h: 34, radius: 17, fill: { type: 'solid', color: '#C9CCD6' }, name: 'Base' })),
      g(makeShape('rect', { x: 450, y: 590, w: 160, h: 10, radius: 5, fill: { type: 'solid', color: '#A3A6B2' }, name: 'Opening' })),
    ];
  return [
    g(makeShape('rect', { x: 0, y: 0, w: 1000, h: 680, radius: 20, fill: { type: 'solid', color: '#EDEDF0' }, name: 'Window' })),
    g(makeShape('ellipse', { x: 22, y: 20, w: 16, h: 16, fill: { type: 'solid', color: '#FF4B39' }, name: 'Close' })),
    g(makeShape('ellipse', { x: 46, y: 20, w: 16, h: 16, fill: { type: 'solid', color: '#FFE600' }, name: 'Minimise' })),
    g(makeShape('ellipse', { x: 70, y: 20, w: 16, h: 16, fill: { type: 'solid', color: '#3EDD8A' }, name: 'Zoom' })),
    g(makeShape('pill', { x: 240, y: 13, w: 520, h: 30, fill: { type: 'solid', color: '#FFFFFF' }, name: 'Address bar' })),
    g(makeImage({ x: 12, y: 56, w: 976, h: 612, radius: 10, name: 'Page' })),
  ];
}

function DeviceGlyph({ d }: { d: Device }) {
  const ink = 'currentColor';
  const scr = '#C9C9D3';
  if (d === 'phone')
    return (
      <>
        <rect x="13" y="3" width="14" height="34" rx="3" fill={ink} />
        <rect x="14.5" y="4.5" width="11" height="31" rx="2" fill={scr} />
        <rect x="17.5" y="5.5" width="5" height="1.6" rx="0.8" fill={ink} />
      </>
    );
  if (d === 'tablet')
    return (
      <>
        <rect x="4" y="8" width="32" height="24" rx="2.5" fill={ink} />
        <rect x="5.5" y="9.5" width="29" height="21" rx="1.2" fill={scr} />
      </>
    );
  if (d === 'laptop')
    return (
      <>
        <rect x="7" y="9" width="26" height="17" rx="1.6" fill={ink} />
        <rect x="8.2" y="10.2" width="23.6" height="14.6" rx="0.6" fill={scr} />
        <rect x="4" y="26" width="32" height="2.4" rx="1.2" fill="#A3A6B2" />
      </>
    );
  return (
    <>
      <rect x="3" y="8" width="34" height="24" rx="2" fill="#E4E4E9" />
      <circle cx="6" cy="10.6" r="0.9" fill="#FF4B39" />
      <circle cx="8.6" cy="10.6" r="0.9" fill="#FFE600" />
      <circle cx="11.2" cy="10.6" r="0.9" fill="#3EDD8A" />
      <rect x="3.6" y="13" width="32.8" height="18.4" rx="1" fill={scr} />
    </>
  );
}

const SHAPE_COLORS = [REKALUNA_RED, '#FF4B39', '#FFE600', '#3EDD8A', '#FF3C8E', '#0B0B0D', '#9AA2EA', '#0AA0FF'];

export default function ElementsPanel() {
  const editor = useEditor();
  const [q, setQ] = useState('');
  const [all, setAll] = useState<string | null>(null);

  if (q.trim()) return <LocalGraphicsSearch q={q} setQ={setQ} />;
  if (all === 'shapes') return <AllShapes back={() => setAll(null)} />;

  const lines: { label: string; patch: Partial<LineElement> }[] = [
    { label: 'Line', patch: {} },
    { label: 'Arrow', patch: { end: 'arrow' } },
    { label: 'Pointer', patch: { end: 'triangle' } },
    { label: 'Dashed', patch: { dash: 'dash' } },
    { label: 'Dotted', patch: { dash: 'dot', width: 6 } },
    { label: 'Both ends', patch: { start: 'circle', end: 'circle' } },
    { label: 'Bend', patch: { curve: 40, end: 'arrow', h: 120 } },
    { label: 'Thick', patch: { width: 16 } },
  ];
  const frames: ShapeKind[] = ['rect', 'ellipse', 'arch', 'squircle', 'blob', 'heart', 'star', 'hexagon', 'flower', 'triangle', 'diamond', 'cloud'];
  const charts: ChartElement['kind'][] = ['column', 'bar', 'line', 'area', 'pie', 'donut', 'progress'];

  return (
    <>
      <Search value={q} onChange={setQ} placeholder="Search icons and graphics" />
      <Section title="Shapes" action={<button onClick={() => setAll('shapes')}>See all</button>}>
        <div className="grid-4">
          {SHAPE_KINDS.slice(0, 8).map((s, i) => {
            const item: LibraryItem = { kind: 'shape', shape: s.kind, color: SHAPE_COLORS[i % SHAPE_COLORS.length] };
            return (
              <button key={s.kind} className="shape-tile" title={s.label} onClick={() => addLibraryItem(editor, item)} {...dragProps(item)}>
                <svg viewBox="0 0 40 40">
                  <ShapeGlyph kind={s.kind} color={item.color!} />
                </svg>
              </button>
            );
          })}
        </div>
        <button className="btn btn-ink btn-block" style={{ height: 36, marginTop: 10 }} onClick={() => editor.ui.set({ tool: 'pen', penEditId: null, selection: [] })}>
          <Icon name="bezier" /> Draw your own shape
        </button>
        <p className="hint" style={{ marginTop: 8 }}>
          Click for corners, drag for curves, press P any time. Select two shapes to merge, cut or overlap them.
        </p>
      </Section>
      <Section title="Lines and arrows">
        <div className="grid-4">
          {lines.map((l) => {
            const el = makeLine({ w: 400, ...l.patch });
            const item: LibraryItem = { kind: 'elements', elements: [el] };
            return (
              <button key={l.label} className="shape-tile" title={l.label} onClick={() => addLibraryItem(editor, item)} {...dragProps(item)}>
                <svg viewBox="0 0 40 40">
                  <path
                    d={l.patch.curve ? 'M6 30 Q20 4 34 30' : 'M6 20 H34'}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={l.patch.width ? 5 : 2.4}
                    strokeDasharray={l.patch.dash === 'dash' ? '6 4' : l.patch.dash === 'dot' ? '0.1 5' : undefined}
                    strokeLinecap="round"
                  />
                  {l.patch.end === 'arrow' ? <path d={l.patch.curve ? 'M28 23 L34 30 L26 31' : 'M28 14 L34 20 L28 26'} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" /> : null}
                  {l.patch.end === 'triangle' ? <path d="M28 14 L36 20 L28 26 Z" fill="currentColor" /> : null}
                  {l.patch.start === 'circle' ? (
                    <>
                      <circle cx="6" cy="20" r="3.4" fill="currentColor" />
                      <circle cx="34" cy="20" r="3.4" fill="currentColor" />
                    </>
                  ) : null}
                </svg>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Collage grids">
        <div className="grid-3">
          {GRIDS.map((g, i) => {
            const item = (): LibraryItem => ({ kind: 'elements', elements: gridElements(g) });
            return (
              <button key={i} className="shape-tile" title="Collage grid" onClick={() => addLibraryItem(editor, item())} {...dragProps(item)}>
                <svg viewBox="0 0 40 40">
                  {g.map(([x, y, w, h], j) => (
                    <rect key={j} x={4 + x * 32 + 1} y={4 + y * 32 + 1} width={w * 32 - 2} height={h * 32 - 2} rx="1.5" fill="#C9C9D3" />
                  ))}
                </svg>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Device frames">
        <p className="hint" style={{ margin: '-2px 0 8px' }}>
          Drop a screenshot onto the screen.
        </p>
        <div className="grid-4">
          {DEVICES.map((d) => {
            const item = (): LibraryItem => ({ kind: 'elements', elements: deviceElements(d.id) });
            return (
              <button key={d.id} className="shape-tile" title={d.label} onClick={() => addLibraryItem(editor, item())} {...dragProps(item)}>
                <svg viewBox="0 0 40 40">
                  <DeviceGlyph d={d.id} />
                </svg>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Photo frames">
        <p className="hint" style={{ margin: '-2px 0 8px' }}>
          Drop a photo onto a frame and it fills the shape.
        </p>
        <div className="grid-4">
          {frames.map((k) => {
            const item: LibraryItem = { kind: 'elements', elements: [makeImage({ w: 400, h: k === 'arch' ? 520 : 400, mask: k === 'rect' ? null : k, radius: k === 'rect' ? 24 : 0 })] };
            return (
              <button key={k} className="shape-tile" title="Frame" onClick={() => addLibraryItem(editor, item)} {...dragProps(item)}>
                <svg viewBox="0 0 40 40">
                  <path d={shapePath(k, 40, k === 'arch' ? 40 : 40, k === 'rect' ? 6 : 4)} fill="#D6D6DE" />
                  <path d="M10 28 l7 -8 l5 5 l4 -4 l6 7 z" fill="#A6A6B2" />
                </svg>
              </button>
            );
          })}
        </div>
      </Section>
      {(['Characters', 'Voxel', 'Glass'] as const).map((g) => (
      <Section key={g} title={g === 'Voxel' ? 'Voxel objects' : g === 'Glass' ? 'Glass shapes' : 'Characters'}>
        <div className="grid-3">
          {STICKERS.filter((s) => s.group === g).map((s) => {
            const item: LibraryItem = { kind: 'photo', url: s.url, name: s.name, w: s.w, h: s.h, credit: 'OpenTempl library' };
            return (
              <button key={s.url} className="shape-tile" title={s.name} onClick={() => addLibraryItem(editor, item)} {...dragProps(item)}>
                <img src={s.url} alt={s.name} style={{ width: '78%', height: '78%', objectFit: 'contain' }} loading="lazy" />
              </button>
            );
          })}
        </div>
      </Section>
      ))}
      <Section title="Charts">
        <div className="grid-4">
          {charts.map((k) => {
            const item: LibraryItem = { kind: 'elements', elements: [makeChart(k)] };
            return (
              <button key={k} className="shape-tile" title={k} onClick={() => addLibraryItem(editor, item)} {...dragProps(item)}>
                <ChartGlyph kind={k} />
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Tables and codes">
        <div className="grid-2">
          <button className="btn btn-outline" onClick={() => addLibraryItem(editor, { kind: 'elements', elements: [makeTable()] })}>
            <Icon name="table" /> Table
          </button>
          <button className="btn btn-outline" onClick={() => addLibraryItem(editor, { kind: 'elements', elements: [makeQr('https://example.com')] })}>
            <Icon name="qr" /> QR code
          </button>
        </div>
      </Section>
    </>
  );
}

function ShapeGlyph({ kind, color }: { kind: ShapeKind; color: string }) {
  const wide: Partial<Record<ShapeKind, [number, number]>> = { pill: [40, 16], halfcircle: [40, 20], ticket: [40, 22], arrow: [40, 26], chevron: [40, 28], arch: [30, 40] };
  const [w, h] = wide[kind] ?? [40, 40];
  return <path transform={`translate(${(40 - w) / 2} ${(40 - h) / 2})`} d={shapePath(kind, w, h, 4)} fill={color === '#0B0B0D' ? 'currentColor' : color} />;
}

function ChartGlyph({ kind }: { kind: ChartElement['kind'] }) {
  const c = REKALUNA_RED;
  const r = '#FF4B39';
  return (
    <svg viewBox="0 0 40 40">
      {kind === 'column' ? (
        <>
          <rect x="7" y="20" width="6" height="14" rx="1.5" fill={c} />
          <rect x="17" y="10" width="6" height="24" rx="1.5" fill={r} />
          <rect x="27" y="15" width="6" height="19" rx="1.5" fill={c} />
        </>
      ) : kind === 'bar' ? (
        <>
          <rect x="6" y="7" width="16" height="6" rx="1.5" fill={c} />
          <rect x="6" y="17" width="26" height="6" rx="1.5" fill={r} />
          <rect x="6" y="27" width="20" height="6" rx="1.5" fill={c} />
        </>
      ) : kind === 'line' || kind === 'area' ? (
        <>
          {kind === 'area' ? <path d="M5 30 L14 20 L22 24 L35 9 L35 34 L5 34 Z" fill={c} opacity=".25" /> : null}
          <path d="M5 30 L14 20 L22 24 L35 9" fill="none" stroke={c} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        </>
      ) : kind === 'progress' ? (
        <>
          <circle cx="20" cy="20" r="12" fill="none" stroke="#D9D9DF" strokeWidth="5" />
          <circle cx="20" cy="20" r="12" fill="none" stroke={c} strokeWidth="5" strokeDasharray="54 100" transform="rotate(-90 20 20)" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="20" cy="20" r="14" fill={c} />
          <path d="M20 20 L20 6 A14 14 0 0 1 33 25 Z" fill={r} />
          <path d="M20 20 L33 25 A14 14 0 0 1 22 34 Z" fill="#FFE600" />
          {kind === 'donut' ? <circle cx="20" cy="20" r="7" fill="#EDEDF0" /> : null}
        </>
      )}
    </svg>
  );
}

function AllShapes({ back }: { back: () => void }) {
  const editor = useEditor();
  return (
    <>
      <button className="btn btn-sm" onClick={back} style={{ marginBottom: 10 }}>
        <Icon name="chevron-left" /> Elements
      </button>
      <div className="grid-4">
        {SHAPE_KINDS.map((s, i) => {
          const item: LibraryItem = { kind: 'shape', shape: s.kind, color: SHAPE_COLORS[i % SHAPE_COLORS.length] };
          return (
            <button key={s.kind} className="shape-tile" title={s.label} onClick={() => addLibraryItem(editor, item)} {...dragProps(item)}>
              <svg viewBox="0 0 40 40">
                <path d={shapePath(s.kind, 40, 40, 4)} fill={item.color === '#0B0B0D' ? 'currentColor' : item.color} />
              </svg>
            </button>
          );
        })}
      </div>
    </>
  );
}

function LocalGraphicsSearch({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  const editor = useEditor();
  const matches = STICKERS.filter((sticker) => `${sticker.name} ${sticker.group}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <Search value={q} onChange={setQ} placeholder="Search local graphics" />
      {matches.length ? (
        <div className="grid-3">
          {matches.map((sticker) => {
            const item: LibraryItem = { kind: 'photo', url: sticker.url, name: sticker.name, w: sticker.w, h: sticker.h, credit: 'OpenTempl sample library' };
            return (
              <button key={sticker.id} className="shape-tile" title={sticker.name} onClick={() => addLibraryItem(editor, item)} {...dragProps(item)}>
                <img src={sticker.url} alt={sticker.name} style={{ width: '78%', height: '78%', objectFit: 'contain' }} loading="lazy" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="empty">
          <h4>No local graphics match “{q}”</h4>
          <span className="hint">Try a sticker name such as flower, glass or voxel.</span>
        </div>
      )}
      <p className="hint" style={{ marginTop: 16 }}>Graphics are bundled with the editor and stay on this device.</p>
    </>
  );
}
