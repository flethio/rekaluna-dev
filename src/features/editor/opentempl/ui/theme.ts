// Light or dark editor chrome. The pages themselves always render as designed.
const KEY = 'tavla:theme'; // preserve an existing OpenTempl preference on this origin

function readTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme() {
  document.documentElement.dataset.theme = readTheme();
}

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // The in-memory theme still works if browser storage is unavailable.
  }
  document.documentElement.dataset.theme = next;
}

export function isDark() {
  return document.documentElement.dataset.theme === 'dark';
}
