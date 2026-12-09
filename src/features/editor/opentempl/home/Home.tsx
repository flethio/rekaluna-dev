import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wordmark } from '../ui/Logo';
import { Credit, GitHubLink, SHOW_SOURCE } from '../ui/Credit';
import { REPO_URL } from '../links';
import { Icon } from '../ui/icons';
import { navigate } from '../App';
import { deleteDesign, deleteDesigns, duplicateDesign, getThumb, importDesign, listDesigns, onDesignsChange, updateEntry, type DesignEntry } from '../io/designs';
import { pickFiles } from '../io/upload';
import { Menu, Popover, type MenuItem } from '../ui/Popover';
import { TEMPLATES } from '../templates';
import { TemplatePreview } from '../templates/Preview';
import { blended, byScore, loadTemplateIndex, thumbUrl, type TemplateEntry, type TemplateIndex } from '../templates/packs';
import { QUICK_PRINT_PATH } from '../../../../lib/routes';

// Inside the desktop app the download page has nothing to offer.
const DESKTOP_LINK = false;

// Home: a local-first design library, template wall, and starting point for new work.

const BLANKS = [
  ['a3-poster', 'Poster'],
  ['story', 'Story'],
  ['ig-post', 'Post'],
  ['slides', 'Slides'],
  ['a4', 'A4'],
];

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

async function openFile(f: File) {
  const name = f.name.toLowerCase();
  if (name.endsWith('.pdf')) return navigate(`/d/${await (await import('../io/pdfImport')).importPdf(f)}`);
  if (name.endsWith('.pptx')) return navigate(`/d/${await (await import('../io/pptxImport')).importPptx(f)}`);
  if (name.endsWith('.opentempl') || name.endsWith('.tavla')) {
    const id = await importDesign(f);
    if (id) navigate(`/d/${id}`);
  }
}

export function Home({ jump }: { jump?: 'templates' } = {}) {
  const [designs, setDesigns] = useState<DesignEntry[] | null>(null);
  const [q, setQ] = useState('');
  const [tq, setTq] = useState('');
  const [custom, setCustom] = useState(false);
  const [cw, setCw] = useState(1600);
  const [ch, setCh] = useState(900);
  const [tplFilter, setTplFilter] = useState('All');
  const [starredOnly, setStarredOnly] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedDesignIds, setSelectedDesignIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const lastSelectedDesign = useRef<string | null>(null);
  const [drop, setDrop] = useState(false);
  const [index, setIndex] = useState<TemplateIndex | null>(null);
  const wallRef = useRef<HTMLElement>(null);
  const [onHero, setOnHero] = useState(true);
  const [menu, setMenu] = useState(false);
  const openPicked = async () => {
    const [f] = await pickFiles('.opentempl,.tavla,.pdf,.pptx');
    if (f) openFile(f);
  };
  const homeRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  // The templates route scrolls the existing home view to its template wall.
  useEffect(() => {
    if (jump !== 'templates' || !index) return;
    requestAnimationFrame(() => wallRef.current?.scrollIntoView());
  }, [jump, index]);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const ro = new ResizeObserver(() => homeRef.current?.style.setProperty('--bar', `${bar.offsetHeight}px`));
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    document.title = 'Rekaluna Print Editor';
    const load = () =>
      listDesigns().then((list) => {
        setDesigns(list);
        // The Starred filter goes away with the last star; never leave it on with no way back.
        if (!list.some((d) => d.starred)) setStarredOnly(false);
      });
    load();
    loadTemplateIndex().then(setIndex);
    return onDesignsChange(load) as () => void;
  }, []);

  useEffect(() => {
    if (!designs) return;
    const available = new Set(designs.map((design) => design.id));
    setSelectedDesignIds((current) => {
      const next = current.filter((id) => available.has(id));
      return next.length === current.length ? current : next;
    });
  }, [designs]);

  const filtered = useMemo(() => (designs ?? []).filter((d) => (!q || d.title.toLowerCase().includes(q.toLowerCase())) && (!starredOnly || d.starred)), [designs, q, starredOnly]);
  const vibeOrder = Object.entries(index?.vibes ?? {})
    .filter(([id]) => index?.templates.some((t) => t.vibe === id))
    .sort((a, b) => (a[1].order ?? 99) - (b[1].order ?? 99));
  const cats = ['All', 'presentations', ...vibeOrder.map(([id]) => id), 'classics'];
  const catName = (c: string) => (c === 'All' ? 'Every vibe' : c === 'presentations' ? 'Presentations' : c === 'classics' ? 'Classics' : index?.vibes[c]?.name ?? c);
  const query = tq.trim().toLowerCase();
  const matching = useMemo(
    () => (index?.templates ?? []).filter(
      (t) =>
        (tplFilter === 'All' || t.vibe === tplFilter || (tplFilter === 'presentations' && t.formatId === 'slides')) &&
        (!query || `${t.name} ${t.category} ${t.tags.join(' ')} ${index?.vibes[t.vibe]?.name ?? ''}`.toLowerCase().includes(query)),
    ),
    [index, tplFilter, query],
  );
  const packTpls = useMemo(
    () => (tplFilter === 'All' ? blended(matching) : tplFilter === 'presentations' ? [...byScore(matching)].sort((a, b) => (b.pages >= 10 ? 1 : 0) - (a.pages >= 10 ? 1 : 0)) : byScore(matching)),
    [matching, tplFilter],
  );
  const classics = tplFilter === 'classics' || (tplFilter === 'All' && !query) ? TEMPLATES : [];
  const total = index?.templates.length ?? 0;
  const visibleDesignIds = filtered.map((design) => design.id);
  const selectedEntries = (designs ?? []).filter((design) => selectedDesignIds.includes(design.id));
  const allVisibleSelected = visibleDesignIds.length > 0 && visibleDesignIds.every((id) => selectedDesignIds.includes(id));

  const toggleDesignSelection = (id: string, shift = false) => {
    setSelectionMode(true);
    const previousAnchor = lastSelectedDesign.current;
    setSelectedDesignIds((current) => {
      const previousIndex = previousAnchor ? visibleDesignIds.indexOf(previousAnchor) : -1;
      const nextIndex = visibleDesignIds.indexOf(id);
      if (shift && previousIndex >= 0 && nextIndex >= 0) {
        const start = Math.min(previousIndex, nextIndex);
        const end = Math.max(previousIndex, nextIndex);
        const range = visibleDesignIds.slice(start, end + 1);
        const allSelected = range.every((designId) => current.includes(designId));
        const selected = new Set(current);
        range.forEach((designId) => allSelected ? selected.delete(designId) : selected.add(designId));
        return [...selected];
      }
      return current.includes(id) ? current.filter((designId) => designId !== id) : [...current, id];
    });
    lastSelectedDesign.current = id;
  };

  const toggleVisibleSelection = () => {
    const visible = new Set(visibleDesignIds);
    setSelectionMode(true);
    setSelectedDesignIds((current) => {
      if (allVisibleSelected) return current.filter((id) => !visible.has(id));
      return [...new Set([...current, ...visibleDesignIds])];
    });
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedDesignIds([]);
    lastSelectedDesign.current = null;
  };

  const deleteSelectedDesigns = async () => {
    if (!selectedEntries.length || bulkBusy) return;
    const count = selectedEntries.length;
    const prompt = count === 1
      ? `Delete “${selectedEntries[0].title}” from this device? This cannot be undone.`
      : `Delete ${count} selected designs from this device? This cannot be undone.`;
    if (!window.confirm(prompt)) return;
    setBulkBusy(true);
    try {
      await deleteDesigns(selectedEntries.map((design) => design.id));
      exitSelectionMode();
    } catch (error) {
      console.error('Could not delete selected designs', error);
      window.alert('Some designs could not be deleted. Please try again.');
    } finally {
      setBulkBusy(false);
    }
  };

  const duplicateSelectedDesigns = async () => {
    if (!selectedEntries.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      for (const design of selectedEntries) await duplicateDesign(design.id);
      exitSelectionMode();
    } catch (error) {
      console.error('Could not duplicate selected designs', error);
      window.alert('Some designs could not be copied. Please try again.');
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelectedStars = async () => {
    if (!selectedEntries.length || bulkBusy) return;
    const starred = selectedEntries.every((design) => design.starred);
    setBulkBusy(true);
    try {
      await Promise.all(selectedEntries.map((design) => updateEntry(design.id, { starred: !starred })));
    } catch (error) {
      console.error('Could not update selected designs', error);
      window.alert('Some designs could not be updated. Please try again.');
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelectionMode = () => {
    if (selectionMode) exitSelectionMode();
    else setSelectionMode(true);
  };

  return (
    <div
      className="home"
      ref={homeRef}
      onDragOver={(e) => {
        e.preventDefault();
        setDrop(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDrop(false)}
      onScroll={(e) => setOnHero(e.currentTarget.scrollTop < (document.querySelector('.hero')?.clientHeight ?? 600) - 64)}
      onDrop={(e) => {
        e.preventDefault();
        setDrop(false);
        const f = [...e.dataTransfer.files].find((x) => /\.(pdf|pptx|opentempl|tavla)$/i.test(x.name));
        if (f) openFile(f);
      }}
    >
      <header ref={barRef} className={`home-top ${onHero ? 'is-on-hero' : ''}`}>
        <Link className="home-brand" to="/editor" aria-label="Rekaluna Print Editor home">
          <Wordmark size={21} />
        </Link>
        <nav className="home-nav">
          <Link to={QUICK_PRINT_PATH}>Quick Print</Link>
          <button onClick={() => wallRef.current?.scrollIntoView({ behavior: 'smooth' })}>Templates</button>
          {DESKTOP_LINK ? <a href="/download">Desktop app</a> : null}
          <button onClick={() => document.getElementById('your-designs')?.scrollIntoView({ behavior: 'smooth' })}>Your designs</button>
        </nav>
        <div className="grow" />
        <span className="home-gh">
          <GitHubLink />
        </span>
        <button className="btn btn-outline home-open" onClick={openPicked}>
          <Icon name="folder" /> Open a file
        </button>
        <Link className="btn btn-primary" to="/editor/start">
          Start designing
        </Link>
        <button className="home-menu-btn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <Icon name={menu ? 'close' : 'menu'} />
        </button>
        {menu ? (
          <nav className="home-sheet" onClick={() => setMenu(false)}>
          <Link to={QUICK_PRINT_PATH}>Quick Print</Link>
          <button onClick={() => wallRef.current?.scrollIntoView({ behavior: 'smooth' })}>Templates</button>
              <button onClick={() => document.getElementById('your-designs')?.scrollIntoView({ behavior: 'smooth' })}>Your designs</button>
            <button onClick={openPicked}>Open a file</button>
            {DESKTOP_LINK ? <a href="/download">Desktop app</a> : null}
            {SHOW_SOURCE ? (
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                OpenTempl source
              </a>
            ) : null}
          </nav>
        ) : null}

      </header>

      <section className="hero">
        <div className="hero-in">
          <div className="hero-top">
            <div className="hero-copy">
              <div className="hero-kinds" aria-hidden>
                <Icon name="page" size={22} />
                <Icon name="image" size={22} />
                <Icon name="present" size={22} />
              </div>
              <h1>Design, print, and keep it local.</h1>
              <p>
                Create posters, menus, cards, photo sheets and more. {total || 'Hundreds of'} templates, a full editor in your browser, and your designs stay on this device.
              </p>
              <div className="hero-actions">
                <Link className="hero-btn" to="/editor/start">
                  Start designing
                </Link>
                <button className="hero-btn is-ghost" onClick={() => wallRef.current?.scrollIntoView({ behavior: 'smooth' })}>
                  Browse templates
                </button>
                <Link className="hero-btn is-ghost" to={QUICK_PRINT_PATH}>
                  Quick Print
                </Link>
              </div>
              {DESKTOP_LINK ? (
                <a className="hero-desktop" href="/download">
                  <Icon name="download" size={15} /> Desktop app for Mac, Windows and Linux
                </a>
              ) : null}
              <div className="hero-credit">
                <Credit />
              </div>
            </div>
            <div className="home-sample" aria-label="Example template"><div className="home-sample-window">{TEMPLATES[0] ? <TemplatePreview template={TEMPLATES[0]} height={560} /> : null}</div></div>
          </div>
          <div className="hero-base">
            <form
              className="hero-ask"
              onSubmit={(e) => {
                e.preventDefault();
                setTplFilter('All');
                wallRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              <label htmlFor="hero-q">What are you making?</label>
              <div className="hero-ask-row">
                <input id="hero-q" value={tq} onChange={(e) => setTq(e.target.value)} placeholder="A gig poster, a menu" autoComplete="off" />
                <button aria-label="Find templates">
                  <Step dir={1} />
                </button>
              </div>
            </form>
            <div className="hero-col">
              <span className="hero-n">01</span>
              <b>Start blank</b>
              <div className="hero-blanks">
                {BLANKS.map(([id, name]) => (
                  <button key={id} onClick={() => navigate(`/new?format=${id}`)}>
                    {name}
                  </button>
                ))}
                <button onClick={() => setCustom((c) => !c)}>Custom</button>
              </div>
              {custom ? (
                <form
                  className="custom-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    navigate(`/new?w=${cw}&h=${ch}`);
                  }}
                >
                  <input value={cw} onChange={(e) => setCw(Number(e.target.value) || 0)} aria-label="Width in pixels" />
                  <span>×</span>
                  <input value={ch} onChange={(e) => setCh(Number(e.target.value) || 0)} aria-label="Height in pixels" />
                  <button>Create</button>
                </form>
              ) : null}
            </div>
            <div className="hero-col">
              <span className="hero-n">02</span>
              <b>{total || 'Hundreds of'} templates</b>
              <span>In {vibeOrder.length || 'many'} vibes, from Swiss grids to pixel art. Every part can be changed.</span>
            </div>
            <div className="hero-col">
              <span className="hero-n">03</span>
              <b>Yours, offline</b>
              <span>No account, no paywall. Open source, and what you make stays on this computer.</span>
            </div>
          </div>
        </div>
      </section>

      <main>
        <section className="home-section" id="your-designs">
          <div className="home-section-head">
            <h2>Your designs</h2>
            <div className="home-design-controls">
              {designs?.length ? (
                <button className={`btn ${selectionMode ? 'btn-primary' : 'btn-outline'}`} aria-pressed={selectionMode} onClick={toggleSelectionMode}>
                  <Icon name={selectionMode ? 'close' : 'check'} /> {selectionMode ? 'Done selecting' : 'Select designs'}
                </button>
              ) : null}
              {designs?.some((d) => d.starred) ? (
                <div className="chips">
                  <button className={`chip ${!starredOnly ? 'is-on' : ''}`} onClick={() => setStarredOnly(false)}>
                    All
                  </button>
                  <button className={`chip ${starredOnly ? 'is-on' : ''}`} onClick={() => setStarredOnly(true)}>
                    Starred
                  </button>
                </div>
              ) : null}
              {designs?.length ? (
                <div className="field home-search">
                  <Icon name="search" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your designs" aria-label="Search your designs" />
                </div>
              ) : null}
            </div>
          </div>
          {selectionMode || selectedEntries.length ? (
            <div className="design-bulk-actions" role="toolbar" aria-label="Selected design actions" aria-busy={bulkBusy}>
              <strong className="design-bulk-count">{selectedEntries.length} selected</strong>
              <button className="btn btn-outline" onClick={toggleVisibleSelection} disabled={bulkBusy || !visibleDesignIds.length}>
                <Icon name="check" /> {allVisibleSelected ? 'Deselect visible' : 'Select visible'}
              </button>
              {selectedEntries.length ? (
                <>
                  <button className="btn btn-outline" onClick={() => void duplicateSelectedDesigns()} disabled={bulkBusy}>
                    <Icon name="duplicate" /> Make copies
                  </button>
                  <button className="btn btn-outline" onClick={() => void toggleSelectedStars()} disabled={bulkBusy}>
                    <Icon name="star" /> {selectedEntries.every((design) => design.starred) ? 'Unstar' : 'Star'}
                  </button>
                  <button className="btn btn-danger" onClick={() => void deleteSelectedDesigns()} disabled={bulkBusy}>
                    <Icon name="trash" /> Delete
                  </button>
                </>
              ) : null}
              <button className="btn btn-ghost" onClick={exitSelectionMode} disabled={bulkBusy}>Clear selection</button>
            </div>
          ) : null}
          {designs === null ? null : filtered.length ? (
            <div className="design-grid">
              {filtered.map((d) => (
                <DesignCard
                  key={d.id}
                  d={d}
                  selectionMode={selectionMode}
                  selected={selectedDesignIds.includes(d.id)}
                  onToggleSelect={toggleDesignSelection}
                />
              ))}
            </div>
          ) : (
            <p className="home-none">{q ? `Nothing called “${q}”.` : 'No designs yet. Start from a template below, or drop a file anywhere on this page.'}</p>
          )}
        </section>

        <section className="home-section" ref={wallRef}>
          <div className="home-section-head">
            <h2>Templates</h2>
            {query ? (
              <button className="chip is-on" onClick={() => setTq('')}>
                “{tq.trim()}” <Icon name="close" size={12} />
              </button>
            ) : null}
          </div>
          <div className="chips vibe-chips">
            {cats.map((c) => (
              <button key={c} className={`chip ${tplFilter === c ? 'is-on' : ''}`} onClick={() => setTplFilter(c)}>
                {catName(c)}
              </button>
            ))}
          </div>
          {tplFilter !== 'All' && tplFilter !== 'classics' && index?.vibes[tplFilter] ? <p className="muted tpl-blurb">{index.vibes[tplFilter].blurb}</p> : null}
          <Masonry items={tplFilter === 'classics' ? [] : packTpls} vibes={index?.vibes ?? {}} />
          <div className="wall">
            {classics.map((t) => (
              <button key={t.id} className="wall-card is-live" onClick={() => navigate(`/new?template=${t.id}`)}>
                <span className="wall-live">
                  <TemplatePreview template={t} height={300} />
                </span>
                <span className="wall-meta">
                  <b>{t.name}</b>
                  <span>Classics</span>
                </span>
              </button>
            ))}
          </div>
          {query && !packTpls.length ? <div className="home-empty"><p>No template matches “{tq.trim()}”. Try a simpler word, like menu or poster.</p></div> : null}
        </section>

        <footer className="home-foot">
          <Wordmark size={15} />
          <span>Your designs and image assets stay in this browser's local storage.</span>
          <span className="grow" />
          {DESKTOP_LINK ? (
            <a className="home-foot-link" href="/download">
              Desktop app
            </a>
          ) : null}
          <GitHubLink label />
          <Credit />
        </footer>
      </main>
      {drop ? (
        <div className="home-drop">
          <span>Drop an .opentempl file, PDF or PowerPoint file to open it</span>
        </div>
      ) : null}
    </div>
  );
}

// The template wall: a masonry that fills row by row (each card goes into the
// shortest column), so the order of the list reads left to right from the top.
function Masonry({ items, vibes }: { items: TemplateEntry[]; vibes: TemplateIndex['vibes'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCols(Math.max(2, Math.min(6, Math.floor((el.clientWidth + 20) / 240)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const columns = useMemo(() => {
    const out: TemplateEntry[][] = Array.from({ length: cols }, () => []);
    const h = new Array(cols).fill(0);
    for (const t of items) {
      const c = h.indexOf(Math.min(...h));
      out[c].push(t);
      h[c] += t.height / t.width + 0.18; // the caption under each card
    }
    return out;
  }, [items, cols]);
  return (
    <div className="masonry" ref={ref} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {columns.map((col, i) => (
        <div key={i}>
          {col.map((t) => (
            <button key={t.id} className="wall-card" onClick={() => navigate(`/new?template=${t.id}`)}>
              <img src={thumbUrl(t.id)} alt="" loading="lazy" width={240} height={Math.round((240 * t.height) / t.width)} />
              <span className="wall-meta">
                <b>{t.name}</b>
                <span>
                  {vibes[t.vibe]?.name}
                  {t.pages > 1 ? ` · ${t.pages} pages` : ''}
                </span>
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// A plain left or right arrow on the 16 px grid.
function Step({ dir }: { dir: 1 | -1 }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" style={{ transform: dir < 0 ? 'scaleX(-1)' : undefined }} aria-hidden>
      <path d="M2 7h9V5h1v1h1v1h1v2h-1v1h-1v1h-1V9H2z" fill="currentColor" />
    </svg>
  );
}

function DesignCard({
  d,
  selectionMode,
  selected,
  onToggleSelect,
}: {
  d: DesignEntry;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelect: (id: string, shift?: boolean) => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const [renaming, setRenaming] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    getThumb(d.id).then((b) => {
      if (b) {
        url = URL.createObjectURL(b);
        setThumb(url);
      }
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [d.id, d.updatedAt]);

  const openContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.clientX === 0 && event.clientY === 0) {
      setMenu(event.currentTarget.getBoundingClientRect());
    } else {
      setMenu(new DOMRect(event.clientX, event.clientY, 0, 0));
    }
  };

  const items: MenuItem[] = [
    { label: 'Open', icon: 'file', onClick: () => navigate(`/d/${d.id}`) },
    { label: selected ? 'Deselect' : 'Select', icon: 'check', onClick: () => onToggleSelect(d.id) },
    { separator: true },
    { label: 'Rename', icon: 'text', onClick: () => setRenaming(true) },
    { label: 'Make a copy', icon: 'duplicate', onClick: () => duplicateDesign(d.id) },
    { label: d.starred ? 'Unstar' : 'Star', icon: 'star', onClick: () => updateEntry(d.id, { starred: !d.starred }) },
    { separator: true },
    {
      label: 'Delete',
      icon: 'trash',
      danger: true,
      onClick: () => {
        if (window.confirm(`Delete “${d.title}” from this device? This cannot be undone.`)) deleteDesign(d.id);
      },
    },
  ];
  const ratio = d.width / d.height;
  return (
    <div className={`design-card ${selected ? 'is-selected' : ''}`} onContextMenu={openContextMenu}>
      <div className="design-thumb-wrap">
        <button className="design-thumb" onClick={(event) => selectionMode ? onToggleSelect(d.id, event.shiftKey) : navigate(`/d/${d.id}`)}>
          <span className="design-paper" style={{ aspectRatio: `${ratio}`, width: ratio >= 1 ? '86%' : undefined, height: ratio < 1 ? '86%' : undefined }}>
            {thumb ? <img src={thumb} alt="" /> : null}
          </span>
          {d.starred ? (
            <span className="design-star">
              <Icon name="star" size={12} />
            </span>
          ) : null}
        </button>
        {selectionMode ? (
          <button
            className={`design-select ${selected ? 'is-selected' : ''}`}
            aria-label={`${selected ? 'Deselect' : 'Select'} ${d.title}`}
            aria-pressed={selected}
            title={`${selected ? 'Deselect' : 'Select'} project`}
            onClick={(event) => onToggleSelect(d.id, event.shiftKey)}
          >
            {selected ? <Icon name="check" /> : null}
          </button>
        ) : null}
      </div>
      <div className="design-meta">
        <div style={{ minWidth: 0, flex: 1 }}>
          {renaming ? (
            <input
              autoFocus
              className="num"
              style={{ width: '100%' }}
              defaultValue={d.title}
              onBlur={async (e) => {
                setRenaming(false);
                const title = e.target.value.trim();
                if (title && title !== d.title) {
                  const { openDesign } = await import('../io/designs');
                  const o = await openDesign(d.id);
                  o?.doc.setMeta({ title });
                  await o?.close();
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setRenaming(false);
              }}
            />
          ) : (
            <div className="design-title">{d.title}</div>
          )}
          <div className="design-sub tabular">
            {d.width} × {d.height} · {d.pages} {d.pages === 1 ? 'page' : 'pages'} · {ago(d.updatedAt)}
          </div>
        </div>
        <button
          className="icon-btn"
          onClick={(event) => setMenu((event.currentTarget as HTMLElement).getBoundingClientRect())}
          title="Project actions"
          aria-label={`Project actions for ${d.title}`}
          aria-haspopup="menu"
        >
          <Icon name="more" />
        </button>
      </div>
      {menu ? (
        <Popover anchor={menu} onClose={() => setMenu(null)} className="menu" placement="bottom-end">
          <Menu items={items} onClose={() => setMenu(null)} />
        </Popover>
      ) : null}
    </div>
  );
}
