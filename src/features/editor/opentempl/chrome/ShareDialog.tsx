import { useState } from 'react';
import { useEditor } from '../editor/Editor';
import { Icon } from '../ui/icons';
import { useEscape } from '../ui/useEscape';

/** Sharing is an explicit local file export; no cloud sync or collaboration provider is wired in. */
export function ShareDialog() {
  const editor = useEditor();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => !busy && editor.ui.set({ shareOpen: false });
  useEscape(close);

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const { exportDesign } = await import('../export/exporters');
      await exportDesign(editor.doc, {
        format: 'tavla',
        pageIds: [],
        scale: 1,
        transparent: false,
        quality: 0.9,
        pdfQuality: 'standard',
      });
      editor.toast('Design file downloaded. Share it using your own method.');
      editor.ui.set({ shareOpen: false });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create the design file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim" onPointerDown={(event) => event.target === event.currentTarget && close()}>
      <div className="dialog" role="dialog" aria-label="Share a design file">
        <div className="dialog-head">
          <h2>Share a copy</h2>
          <button className="icon-btn" onClick={close} title="Close" disabled={busy}>
            <Icon name="close" />
          </button>
        </div>
        <div className="dialog-body stack" style={{ gap: 16 }}>
          <p className="hint" style={{ margin: 0 }}>
            Designs and embedded image bytes stay in this browser. Download a self-contained .opentempl file, then send it yourself. Live sharing and cloud sync are not enabled.
          </p>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button className="btn btn-primary" onClick={() => void download()} disabled={busy}>
            <Icon name="download" /> {busy ? 'Preparing file…' : 'Download .opentempl file'}
          </button>
          <button className="btn btn-outline" onClick={close} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
