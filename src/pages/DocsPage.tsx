import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../lib/icons";
import { useI18n, type MessageKey } from "../lib/i18n";
import {
  DOC_GROUPS,
  DOC_NAV,
  docSearch,
  renderDoc,
  type DocGroupKey,
} from "../lib/docs";

const GROUP_LABEL: Record<DocGroupKey, MessageKey> = {
  start: "docsGroupStart",
  tools: "docsGroupTools",
  reference: "docsGroupReference",
  project: "docsGroupProject",
};

export default function DocsPage() {
  const { slug } = useParams();
  const nav = useNavigate();
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");

  const active = useMemo(() => DOC_NAV.find((item) => item.slug === slug) ?? null, [slug]);
  const doc = useMemo(
    () =>
      active
        ? renderDoc(active, locale)
        : slug
          ? null
          : renderDoc({ slug: "docs", file: "README.md", groupKey: "start" }, locale),
    [active, slug, locale],
  );

  const results = useMemo(() => docSearch(query, locale), [query, locale]);
  const navTitles = useMemo(
    () => new Map(DOC_NAV.map((item) => [item.slug, renderDoc(item, locale).title])),
    [locale],
  );
  const flatIndex = active ? DOC_NAV.findIndex((item) => item.slug === active.slug) : -1;
  const prev = flatIndex > 0 ? DOC_NAV[flatIndex - 1] : null;
  const next = flatIndex >= 0 && flatIndex < DOC_NAV.length - 1 ? DOC_NAV[flatIndex + 1] : null;

  return (
    <div className="max-w-[1280px] mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">{t("docs")}</h1>
        <p className="text-sm text-muted mt-1">{t("docsSubtitle")}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)_210px] gap-6 items-start">
        {/* Sidebar */}
        <aside className="lg:sticky lg:top-20 space-y-4">
          <div className="flex items-center gap-2 border rounded-xl px-3 py-2" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
            <Icon name="search" className="text-muted" size="sm" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("docsSearch")}
              className="flex-1 bg-transparent outline-none text-sm min-w-0"
              aria-label={t("docsSearch")}
            />
          </div>

          {query.trim() ? (
            <div className="card p-2 space-y-1">
              {results.length === 0 && <p className="text-sm text-muted p-2">{t("noMatches")}</p>}
              {results.map((result) => (
                <button
                  key={result.slug}
                  onClick={() => {
                    nav("/docs/" + result.slug);
                    setQuery("");
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-[color:var(--canvas)]"
                >
                  <div className="text-sm font-medium">{result.title}</div>
                  <div className="text-xs text-muted mt-0.5 line-clamp-2">{result.snippet}</div>
                </button>
              ))}
            </div>
          ) : (
            <nav className="card p-2 space-y-3">
              <Link
                to="/docs"
                className={
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-snappy "
                  + (!active ? "bg-[rgba(156,28,38,0.08)] text-[color:var(--brand)] font-semibold" : "hover:bg-[color:var(--canvas)]")
                }
              >
                <Icon name="book" /> {t("docsHome")}
              </Link>
              {DOC_GROUPS.map((group) => (
                <div key={group}>
                  <div className="label px-2.5 pb-1">{t(GROUP_LABEL[group])}</div>
                  <ul className="space-y-0.5">
                    {DOC_NAV.filter((item) => item.groupKey === group).map((item) => (
                      <li key={item.slug}>
                        <Link
                          to={"/docs/" + item.slug}
                          className={
                            "block rounded-lg px-2.5 py-2 text-sm transition-snappy "
                            + (active?.slug === item.slug
                              ? "bg-[rgba(156,28,38,0.08)] text-[color:var(--brand)] font-semibold"
                              : "hover:bg-[color:var(--canvas)]")
                          }
                        >
                          {navTitles.get(item.slug) ?? item.slug}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          )}

          {/* Mobile doc switcher */}
          <select
            className="input lg:hidden"
            aria-label={t("docsAll")}
            value={active?.slug ?? ""}
            onChange={(event) => nav(event.target.value ? "/docs/" + event.target.value : "/docs")}
          >
            <option value="">{t("docsHome")}</option>
            {DOC_GROUPS.map((group) => (
              <optgroup key={group} label={t(GROUP_LABEL[group])}>
                {DOC_NAV.filter((item) => item.groupKey === group).map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {navTitles.get(item.slug) ?? item.slug}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </aside>

        {/* Article */}
        <article>
          <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted mb-4" aria-label="Breadcrumb">
            <Link to="/docs" className="hover:text-[color:var(--brand)]">{t("docs")}</Link>
            {active && (
              <>
                <Icon name="chevron-right" size="2xs" />
                <span>{t(GROUP_LABEL[active.groupKey])}</span>
                <Icon name="chevron-right" size="2xs" />
                <span className="text-ink">{doc?.title}</span>
              </>
            )}
          </nav>

          {doc ? (
            <div className="card p-5 md:p-8">
              {doc.toc.length > 2 && (
                <details className="mb-6 xl:hidden rounded-lg border p-3" style={{ borderColor: "var(--line)" }}>
                  <summary className="text-sm font-medium cursor-pointer">{t("docsOnThisPage")}</summary>
                  <ul className="mt-2 space-y-1 text-sm">
                    {doc.toc.map((heading) => (
                      <li key={heading.id} className={heading.level === 3 ? "pl-4" : ""}>
                        <a href={"#" + heading.id} className="text-muted hover:text-[color:var(--brand)]">
                          {heading.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="docs-prose" dangerouslySetInnerHTML={{ __html: doc.html }} />
            </div>
          ) : (
            <div className="card p-8 text-center">
              <h2 className="text-lg font-semibold">{t("docsNotFound")}</h2>
              <button className="btn btn-primary mt-4" onClick={() => nav("/docs")}>
                <Icon name="book" /> {t("docsHome")}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 mt-4">
            {prev ? (
              <Link to={"/docs/" + prev.slug} className="btn btn-secondary max-w-[45%]">
                <Icon name="chevron-left" /> <span className="truncate">{navTitles.get(prev.slug) ?? prev.slug}</span>
              </Link>
            ) : <span />}
            {next ? (
              <Link to={"/docs/" + next.slug} className="btn btn-secondary max-w-[45%]">
                <span className="truncate">{navTitles.get(next.slug) ?? next.slug}</span> <Icon name="chevron-right" />
              </Link>
            ) : <span />}
          </div>
        </article>

        {/* Table of contents */}
        {doc && doc.toc.length > 2 && (
          <aside className="hidden xl:block sticky top-20">
            <div className="label mb-2">{t("docsOnThisPage")}</div>
            <ul className="space-y-1.5 text-sm border-l pl-3" style={{ borderColor: "var(--line)" }}>
              {doc.toc.map((heading) => (
                <li key={heading.id} className={heading.level === 3 ? "pl-3" : ""}>
                  <a href={"#" + heading.id} className="text-muted hover:text-[color:var(--brand)] transition-snappy">
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </div>
  );
}
