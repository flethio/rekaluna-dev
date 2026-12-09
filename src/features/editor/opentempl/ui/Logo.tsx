const REKALUNA_RED = '#9c1c26';

// Rekaluna's print mark keeps the editor inside the host app's identity.
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        display: 'grid',
        placeItems: 'center',
        flex: 'none',
        borderRadius: Math.max(5, size * 0.22),
        background: REKALUNA_RED,
      }}
    >
      <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 8V4h10v4M7 17H5a2 2 0 0 1-2-2v-3a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v3a2 2 0 0 1-2 2h-2" />
        <path d="M7 14h10v6H7zM17 12h.01" />
      </svg>
    </span>
  );
}

export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.4, fontWeight: 600, fontSize: size, letterSpacing: '-0.045em' }}>
      <Mark size={size * 1.25} />
      Rekaluna
    </span>
  );
}

export function Sign({ size = 40 }: { size?: number; mood?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, display: 'grid', placeItems: 'center', color: 'var(--ink-3)' }}
    >
      <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges">
        <rect x="0.5" y="0.5" width="15" height="15" rx="4" fill="none" stroke="currentColor" strokeWidth="1" />
        <path d="M5 13V3h5a3 3 0 0 1 0 6H5m4 0 4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
