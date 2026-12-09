import { useEffect, useState } from 'react';
import { Editor, EditorContext } from './Editor';
import { openDesign, type OpenDesign } from '../io/designs';
import { importFiles } from '../io/upload';
import { takeEditorTransferForDesign } from '../../io/transfer';
import { Loading, navigate } from '../App';
import { TopBar } from '../chrome/TopBar';
import { Rail } from '../chrome/Rail';
import { SidePanel } from '../chrome/SidePanel';
import { ContextToolbar } from '../toolbar/ContextToolbar';
import { Viewport } from '../canvas/Viewport';
import { Rulers } from '../canvas/Rulers';
import { StatusBar } from '../chrome/StatusBar';
import { ContextMenu } from '../chrome/ContextMenu';
import { CommandPalette } from '../chrome/CommandPalette';
import { ExportDialog } from '../chrome/ExportDialog';
import { ShareDialog } from '../chrome/ShareDialog';
import { ShortcutsDialog } from '../chrome/ShortcutsDialog';
import { FindReplace } from '../chrome/FindReplace';
import { Present } from '../present/Present';
import { Toast } from '../chrome/Toast';
import { useShortcuts } from './shortcuts';
import { useUI } from './hooks';
import { onFontsChange, preloadFonts } from '../fonts/fonts';
import { startAutoVersions } from '../io/versions';
import { registerCustomFonts } from '../fonts/custom';

// The start page can ask for a rail panel to be open when a new design loads.
const RAIL_PANELS = ['templates', 'elements', 'text', 'photos', 'uploads', 'draw', 'audio', 'brand', 'layers', 'apps'] as const;

function openRequestedPanel(editor: Editor) {
  let id: string | null = null;
  try {
    id = sessionStorage.getItem('opentempl:open-panel');
    sessionStorage.removeItem('opentempl:open-panel');
  } catch {
    return;
  }
  const panel = RAIL_PANELS.find((p) => p === id);
  if (!panel) return;
  editor.openPanel(panel);
  if (panel === 'draw') editor.ui.set({ tool: 'draw' });
}

async function transferFiles(images: { src: string; name: string }[]) {
  return Promise.all(
    images.map(async ({ src, name }) => {
      // Quick Print queues data:image URLs only; decoding them with fetch is local
      // and never sends the image to a server.
      const response = await fetch(src);
      if (!response.ok) throw new Error(`Could not read ${name}`);
      const blob = await response.blob();
      return new File([blob], name, { type: blob.type || 'image/png' });
    }),
  );
}

export function EditorScreen({ id }: { id: string }) {
  const [state, setState] = useState<{ open: OpenDesign; editor: Editor } | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let opened: OpenDesign | null = null;
    let offFonts: (() => void) | null = null;
    let stopVersions: (() => void) | null = null;
    (async () => {
      await registerCustomFonts().catch(() => {});
      opened = await openDesign(id);
      if (cancelled) {
        await opened?.close();
        return;
      }
      if (!opened) {
        setMissing(true);
        return;
      }
      const editor = new Editor(opened.doc);
      // A handle for the upstream editor's browser tests in development builds only.
      if (import.meta.env.DEV) (window as unknown as { __tavla: Editor }).__tavla = editor;

      // Quick Print passes its already-local image data in memory, then the
      // editor stores decoded bytes in this design's local IndexedDB asset store.
      const staged = takeEditorTransferForDesign(id);
      if (staged.length) {
        try {
          await importFiles(editor, await transferFiles(staged));
        } catch {
          editor.toast('One or more Quick Print images could not be opened.');
        }
      }
      if (cancelled) {
        await opened.close();
        return;
      }

      const families = Object.values(opened.doc.snapshot.elements).flatMap((element) => ('fontFamily' in element ? [element.fontFamily] : []));
      preloadFonts(families).then(() => editor.refitAllText());
      offFonts = onFontsChange(() => editor.refitAllText()) as () => void;
      stopVersions = startAutoVersions(opened.doc);
      openRequestedPanel(editor);
      setState({ open: opened, editor });
      document.title = `${opened.doc.snapshot.meta.title} · Rekaluna`;
    })();
    return () => {
      cancelled = true;
      offFonts?.();
      stopVersions?.();
      opened?.close();
    };
  }, [id]);

  if (missing)
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', background: 'var(--paper)' }}>
        <div style={{ display: 'grid', justifyItems: 'center', gap: 14, textAlign: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 28, fontWeight: 500, letterSpacing: '-0.03em' }}>This design is not on this device</h2>
          <p className="muted" style={{ margin: '0 0 6px', maxWidth: 380 }}>Designs stay in the browser that made them. Open a local .opentempl file or choose a template to start.</p>
          <button className="btn btn-ink" onClick={() => navigate('/')}>
            Back to your designs
          </button>
        </div>
      </div>
    );
  if (!state) return <Loading label="Opening your design" />;
  return (
    <EditorContext.Provider value={state.editor}>
      <EditorLayout />
    </EditorContext.Provider>
  );
}

function EditorLayout() {
  useShortcuts();
  const presenting = useUI((state) => state.presenting);
  const exportOpen = useUI((state) => state.exportOpen);
  const shareOpen = useUI((state) => state.shareOpen);
  const commandOpen = useUI((state) => state.commandOpen);
  const shortcutsOpen = useUI((state) => state.shortcutsOpen);
  const findOpen = useUI((state) => state.findOpen);
  return (
    <div className="editor">
      <TopBar />
      <Rail />
      <SidePanel />
      <main className="workspace">
        <ContextToolbar />
        <Rulers />
        <Viewport />
        <StatusBar />
      </main>
      <ContextMenu />
      {commandOpen ? <CommandPalette /> : null}
      {exportOpen ? <ExportDialog /> : null}
      {shareOpen ? <ShareDialog /> : null}
      {shortcutsOpen ? <ShortcutsDialog /> : null}
      {findOpen ? <FindReplace /> : null}
      {presenting ? <Present /> : null}
      <Toast />
    </div>
  );
}
