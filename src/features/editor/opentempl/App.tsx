import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Home } from './home/Home';
import { Start } from './start/Start';
import { EditorScreen } from './editor/EditorScreen';
import { createDesign } from './io/designs';
import { track } from './stats/client';
import { formatById } from './doc/formats';
import { findTemplate } from './templates';
import { IconSheet } from './ui/IconSheet';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Presenter } from './present/Presenter';
import { RenderTemplate } from './templates/RenderTemplate';
import { fromRekalunaEditorUrl, navigate } from './navigation';

export { navigate } from './navigation';

declare global {
  interface Window {
    tavlaDesktop?: { platform: string; onOpenFile: (cb: (f: { name: string; bytes: Uint8Array }) => void) => void };
  }
}

// Inside the desktop app: make room for the window buttons and open files
// from Finder or Explorer (.tavla, and PowerPoint and PDF through Open With).
if (window.tavlaDesktop) {
  document.documentElement.classList.add('is-desktop', `is-${window.tavlaDesktop.platform}`);
  window.tavlaDesktop.onOpenFile(async (f) => {
    const file = new File([f.bytes as BlobPart], f.name);
    const name = f.name.toLowerCase();
    let id: string | null = null;
    if (name.endsWith('.pptx')) id = await (await import('./io/pptxImport')).importPptx(file);
    else if (name.endsWith('.pdf')) id = await (await import('./io/pdfImport')).importPdf(file);
    else id = await (await import('./io/designs')).importDesign(file);
    if (id) navigate(`/d/${id}`);
  });
}

export function App() {
  const { pathname, search } = useLocation();
  const path = fromRekalunaEditorUrl(pathname, search);

  if (path.startsWith('/d/')) {
    const id = path.slice(3).split('?')[0];
    return (
      <ErrorBoundary key={id}>
        <EditorScreen id={id} />
      </ErrorBoundary>
    );
  }
  if (path === '/icons') return <IconSheet />;
  if (path.startsWith('/render')) return <RenderTemplate query={path.split('?')[1] ?? ''} />;
  if (path.startsWith('/presenter/')) return <Presenter id={path.slice(11).split('?')[0]} />;
  if (path.startsWith('/new')) return <NewDesign query={path.split('?')[1] ?? ''} />;
  if (path === '/start') return <Start />;
  if (path === '/templates') return <Home jump="templates" />;
  return <Home />;
}

function NewDesign({ query }: { query: string }) {
  useEffect(() => {
    const q = new URLSearchParams(query);
    const fmt = formatById(q.get('format') ?? '');
    const w = Number(q.get('w'));
    const h = Number(q.get('h'));
    (async () => {
      const tpl = q.get('template') ? await findTemplate(q.get('template')!) : undefined;
      let id: string;
      if (tpl) {
        track('template_opened');
        const built = await tpl.build();
        id = await createDesign({ snapshot: built.snapshot, assets: built.assets });
      } else {
        id = await createDesign({
          meta: fmt
            ? { width: fmt.width, height: fmt.height, title: fmt.name, formatId: fmt.id, unit: fmt.unit ?? 'px' }
            : w && h
              ? { width: w, height: h, title: 'Custom size' }
              : {},
        });
      }
      navigate(`/d/${id}`, { replace: true });
    })();
  }, [query]);
  return <Loading label="Laying out a fresh sheet" />;
}

export function Loading({ label }: { label: string }) {
  return (
    <div style={{ height: '100%', display: 'grid', placeItems: 'center', background: 'var(--paper)' }}>
      <div style={{ display: 'grid', justifyItems: 'center', gap: 14, color: 'var(--ink-2)', fontWeight: 500 }}>
        <div className="loading-line" />
        {label}
      </div>
    </div>
  );
}
