// Loads the Markdown docs from /docs as the single source of truth and renders
// them for the in-app documentation pages. Files may contain `<!-- en -->` and
// `<!-- id -->` blocks; the locale block is shown per user language.

import { marked } from "marked";
import type { Locale } from "./i18n";

const modules = import.meta.glob("/docs/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export interface DocNavItem {
  slug: string;
  file: string;
  groupKey: DocGroupKey;
}

export type DocGroupKey = "start" | "tools" | "reference" | "project";

export const DOC_NAV: DocNavItem[] = [
  { slug: "mulaidsini", file: "mulaidsini.md", groupKey: "start" },
  { slug: "faq", file: "faq.md", groupKey: "start" },
  { slug: "kendala", file: "kendala.md", groupKey: "start" },
  { slug: "quick-print", file: "quick-print.md", groupKey: "tools" },
  { slug: "photo-sheet", file: "photo-sheet.md", groupKey: "tools" },
  { slug: "print-queue", file: "print-queue.md", groupKey: "tools" },
  { slug: "print-presets", file: "print-presets.md", groupKey: "tools" },
  { slug: "price-desk", file: "price-desk.md", groupKey: "tools" },
  { slug: "pintas", file: "pintas.md", groupKey: "reference" },
  { slug: "privacy", file: "privacy.md", groupKey: "reference" },
  { slug: "development", file: "development.md", groupKey: "project" },
  { slug: "contributing", file: "contributing.md", groupKey: "project" },
  { slug: "changelog", file: "changelog.md", groupKey: "project" },
];

export const DOC_GROUPS: DocGroupKey[] = ["start", "tools", "reference", "project"];

function docPath(file: string) {
  return "/docs/" + file;
}

function pickLocaleBlock(raw: string, locale: Locale): string {
  if (!/<!--\s*(en|id)\s*-->/.test(raw)) return raw;
  const parts = raw.split(/<!--\s*(en|id)\s*-->/);
  // parts: [preamble, "en", block, "id", block, ...]
  const blocks = new Map<string, string>();
  for (let i = 1; i + 1 < parts.length; i += 2) {
    blocks.set(parts[i], parts[i + 1]);
  }
  return blocks.get(locale) ?? blocks.get("en") ?? raw;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function rewriteLinks(markdown: string): string {
  return markdown.replace(/\]\(\.\/([a-z0-9-]+)\.md(#[^)]*)?\)/gi, (_match, slug, hash = "") => `](/docs/${slug}${hash})`);
}

export interface DocHeading {
  id: string;
  text: string;
  level: number;
}

export interface RenderedDoc {
  slug: string;
  title: string;
  html: string;
  toc: DocHeading[];
  raw: string;
}

export function getDocRaw(file: string, locale: Locale): string {
  const raw = modules[docPath(file)] ?? "";
  return pickLocaleBlock(raw, locale);
}

export function renderDoc(item: DocNavItem, locale: Locale): RenderedDoc {
  const raw = getDocRaw(item.file, locale);
  const source = rewriteLinks(raw);
  const toc: DocHeading[] = [];
  const seen = new Map<string, number>();
  const withIds = source.replace(/^(#{2,3})\s+(.+)$/gm, (_match, hashes: string, text: string) => {
    const plain = text.replace(/[*_`]/g, "");
    let id = slugify(plain);
    const count = seen.get(id) ?? 0;
    seen.set(id, count + 1);
    if (count > 0) id = `${id}-${count}`;
    toc.push({ id, text: plain, level: hashes.length });
    return `${hashes} <span id="${id}"></span>${text}`;
  });
  const titleMatch = source.match(/^#\s+(.+)$/m);
  const title = titleMatch ? titleMatch[1].replace(/[*_`]/g, "") : item.slug;
  const html = marked.parse(withIds, { async: false }) as string;
  return { slug: item.slug, title, html, toc, raw };
}

export function docSearch(query: string, locale: Locale): Array<{ slug: string; title: string; snippet: string }> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const results: Array<{ slug: string; title: string; snippet: string; score: number }> = [];
  for (const item of DOC_NAV) {
    const raw = getDocRaw(item.file, locale);
    const plain = raw
      .replace(/<!--[^>]*-->/g, " ")
      .replace(/[#*`>_|-]/g, " ")
      .replace(/\s+/g, " ");
    const titleMatch = raw.match(/^#\s+(.+)$/m);
    const title = titleMatch ? titleMatch[1].replace(/[*_`]/g, "") : item.slug;
    const haystack = (title + " " + plain).toLowerCase();
    const index = haystack.indexOf(q);
    if (index < 0) continue;
    const start = Math.max(0, index - 40);
    results.push({
      slug: item.slug,
      title,
      snippet: plain.slice(start, start + 120).trim(),
      score: title.toLowerCase().includes(q) ? 2 : 1,
    });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, 12);
}
