import { Icon } from "../lib/icons";
import { useI18n, type MessageKey } from "../lib/i18n";
import type { PreflightIssue } from "../lib/preflight";

function renderMessage(
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
  issue: PreflightIssue,
): string {
  return issue.params ? t(issue.messageKey, issue.params) : t(issue.messageKey);
}

export default function PreflightPanel({ issues, compact = false }: { issues: PreflightIssue[]; compact?: boolean }) {
  const { t } = useI18n();
  const warnings = issues.filter((issue) => issue.level === "warning");
  const infos = issues.filter((issue) => issue.level === "info");
  const ordered = [...warnings, ...infos];

  return (
    <section
      className={"rounded-xl border " + (compact ? "p-3" : "card p-4")}
      style={{ borderColor: warnings.length ? "rgba(181, 71, 8, 0.35)" : "var(--line)" }}
      aria-label={t("preflightTitle")}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <Icon name="shield" className={warnings.length ? "" : "text-muted"} style={warnings.length ? { color: "#B54708" } : undefined} />
        <h2 className="text-sm font-semibold">{t("preflightTitle")}</h2>
        {warnings.length > 0 && (
          <span
            className="chip num"
            style={{ background: "rgba(181, 71, 8, 0.1)", color: "#B54708", borderColor: "transparent" }}
          >
            {warnings.length}
          </span>
        )}
      </div>
      {ordered.length === 0 ? (
        <p className="text-xs text-muted">{t("preflightReady")}</p>
      ) : (
        <ul className="space-y-1.5">
          {ordered.map((issue) => (
            <li key={issue.id} className="flex items-start gap-2 text-xs leading-relaxed">
              <Icon
                name={issue.level === "warning" ? "warning" : "circle-info"}
                className="mt-0.5 shrink-0"
                style={issue.level === "warning" ? { color: "#B54708" } : undefined}
                size="sm"
              />
              <span className={issue.level === "warning" ? "" : "text-muted"}>
                {renderMessage(t, issue)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
