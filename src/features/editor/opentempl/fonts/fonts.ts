import list from './local-fonts.json';

export type FontCategory = 'sans' | 'serif' | 'display' | 'hand' | 'mono';

export interface FontInfo {
  family: string;
  category: FontCategory;
  weights: number[];
  italic: boolean;
}

// This list intentionally contains local/system families only. Designs that
// name other families fall back to Host Grotesk and the browser's local sans.
export const FONTS: FontInfo[] = (list as [string, FontCategory, number[], number][]).map(
  ([family, category, weights, italic]) => ({ family, category, weights, italic: !!italic }),
);

const byFamily = new Map(FONTS.map((f) => [f.family, f]));

export function fontInfo(family: string): FontInfo | undefined {
  return byFamily.get(family);
}

export const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
};

export function nearestWeight(family: string, weight: number) {
  const info = byFamily.get(family);
  return info?.weights.length ? info.weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), info.weights[0]) : weight;
}

const requested = new Map<string, Promise<void>>();
let version = 0;
const listeners = new Set<() => void>();

export function fontsVersion() {
  return version;
}

export function onFontsChange(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function bump() {
  version++;
  listeners.forEach((listener) => listener());
}

// Resolve local or system fonts only. There is deliberately no Google Fonts
// stylesheet injection or remote font fetch in the editor.
export function ensureFont(family: string, weight = 400, italic = false): Promise<void> {
  const key = `${family}|${weight}|${italic}`;
  let promise = requested.get(key);
  if (!promise) {
    promise = (async () => {
      if (typeof document === 'undefined' || !document.fonts) return;
      try {
        await document.fonts.load(`${italic ? 'italic ' : ''}${weight} 32px "${family}"`);
        bump();
      } catch {
        // Missing local fonts use the CSS fallback stack without network access.
      }
    })();
    requested.set(key, promise);
  }
  return promise;
}

export function preloadFonts(families: Iterable<string>) {
  return Promise.all([...new Set(families)].map((family) => ensureFont(family)));
}

export function previewFont(family: string) {
  void ensureFont(family);
}

const HOST_FONT_URL = `${import.meta.env.BASE_URL}seo/fonts/host-grotesk-latin.woff2`;
let hostFontCssPromise: Promise<string> | null = null;

async function embeddedHostFontCss() {
  if (!hostFontCssPromise) {
    hostFontCssPromise = (async () => {
      if (typeof window === 'undefined') return '';
      const url = new URL(HOST_FONT_URL, window.location.href);
      if (url.origin !== window.location.origin) return '';
      const response = await fetch(url.href, { credentials: 'same-origin' });
      if (!response.ok) return '';
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const data = `data:font/woff2;base64,${btoa(binary)}`;
      return `@font-face{font-family:'Host Grotesk';font-style:normal;font-weight:300 800;src:url('${data}') format('woff2');}`;
    })().catch(() => '');
  }
  return hostFontCssPromise;
}

// The bundled Host Grotesk face is embedded into SVG exports so they retain a
// consistent local fallback when opened on a device without that font installed.
export async function embeddedFontCss(family: string, _text = ''): Promise<string> {
  return family === 'Host Grotesk' ? embeddedHostFontCss() : '';
}
