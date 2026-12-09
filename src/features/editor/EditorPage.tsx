import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App as OpenTemplApp } from './opentempl/App';
import { attachOpenTemplStyles } from './opentempl/styles/attach';
import { applyTheme } from './opentempl/ui/theme';
import { FORMATS } from './opentempl/doc/formats';
import { createDesign } from './opentempl/io/designs';
import { registerNavigation, toRekalunaEditorUrl } from './opentempl/navigation';
import { stageEditorTransfer, takeEditorTransfer, type TransferImage } from './io/transfer';

export default function EditorPage() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const [handoff, setHandoff] = useState<{ images: TransferImage[]; status: 'creating' | 'error'; message?: string } | null>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.getAttribute('data-theme');
    const previousTitle = document.title;
    applyTheme();
    const detachStyles = attachOpenTemplStyles();
    return () => {
      detachStyles();
      if (previousTheme === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', previousTheme);
      document.title = previousTitle;
    };
  }, []);

  useLayoutEffect(() => {
    return registerNavigation((path, options) => routerNavigate(toRekalunaEditorUrl(path), options));
  }, [routerNavigate]);

  const createFromQuickPrint = useCallback(async (images: TransferImage[]) => {
    setHandoff({ images, status: 'creating' });
    try {
      const format = FORMATS.find((item) => item.id === 'a4')!;
      const id = await createDesign({
        meta: {
          width: format.width,
          height: format.height,
          unit: format.unit ?? 'px',
          formatId: format.id,
          title: 'Quick Print · Edited',
        },
      });
      stageEditorTransfer(id, images);
      setHandoff(null);
      routerNavigate(`/editor/${id}`, { replace: true });
    } catch {
      // Keep the data URLs in this route's state so the user can retry without
      // reopening Quick Print or selecting the files again.
      setHandoff({ images, status: 'error', message: 'Could not create the local design. Your images are still available; try again.' });
    }
  }, [routerNavigate]);

  useEffect(() => {
    if (location.pathname !== '/editor' && location.pathname !== '/editor/') return;
    const images = takeEditorTransfer();
    if (images.length) void createFromQuickPrint(images);
  }, [location.key, location.pathname, createFromQuickPrint]);

  return (
    <div className="opentempl-app">
      <OpenTemplApp />
      {handoff ? (
        <div
          role={handoff.status === 'error' ? 'alert' : 'status'}
          style={{
            position: 'fixed',
            zIndex: 1000,
            left: '50%',
            bottom: 24,
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            maxWidth: 'min(92vw, 560px)',
            padding: '12px 16px',
            border: '1px solid var(--line)',
            borderRadius: 12,
            background: 'var(--sheet)',
            color: 'var(--ink)',
            boxShadow: 'var(--shadow-2)',
          }}
        >
          <span>{handoff.status === 'creating' ? `Preparing ${handoff.images.length} Quick Print image${handoff.images.length === 1 ? '' : 's'}…` : handoff.message}</span>
          {handoff.status === 'error' ? (
            <button className="btn btn-primary" onClick={() => void createFromQuickPrint(handoff.images)}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
