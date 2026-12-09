export type NavigationOptions = { replace?: boolean };
export type NavigationHandler = (path: string, options?: NavigationOptions) => void;

let handler: NavigationHandler | null = null;

/** Connect the upstream editor's simple navigation calls to Rekaluna's BrowserRouter. */
export function registerNavigation(next: NavigationHandler) {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

/**
 * OpenTempl source calls navigate with its original hash-router paths. The
 * Rekaluna adapter keeps those paths inside /editor and converts them to
 * BrowserRouter locations.
 */
export function navigate(path: string, options?: NavigationOptions) {
  const clean = path.replace(/^#/, '') || '/';
  if (handler) {
    handler(clean, options);
    return;
  }
  // Direct entry (for example, a desktop bridge callback) still lands on the
  // integrated Rekaluna route; there is no standalone hash-router entry point.
  window.location.assign(toRekalunaEditorUrl(clean));
}

export function toRekalunaEditorUrl(path: string) {
  let clean = path.replace(/^#/, '') || '/';
  // Rekaluna keeps the original public /editor/:id shape rather than adding
  // OpenTempl's standalone /d/ segment to the browser URL.
  if (clean.startsWith('/d/')) clean = clean.slice(2);
  return clean === '/' ? '/editor' : `/editor${clean.startsWith('/') ? clean : `/${clean}`}`;
}

/** Turn /editor/:id back into the upstream editor's /d/:id route. */
export function fromRekalunaEditorUrl(pathname: string, search = '') {
  const suffix = pathname.replace(/^\/editor(?=\/|$)/, '') || '/';
  const known = ['/d/', '/start', '/templates', '/new', '/icons', '/render', '/presenter/'];
  const route = known.some((prefix) => suffix === prefix || suffix.startsWith(prefix))
    ? suffix
    : suffix === '/'
      ? '/'
      : `/d${suffix}`;
  return `${route}${search}`;
}
