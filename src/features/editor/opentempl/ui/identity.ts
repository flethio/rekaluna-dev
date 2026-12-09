const KEY = 'opentempl:local-name';

/** Comments are local annotations in this build, not shared presence. */
export function localName() {
  try {
    return localStorage.getItem(KEY)?.trim() || 'You';
  } catch {
    return 'You';
  }
}
