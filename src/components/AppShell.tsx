import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../lib/icons";
import { useCommandPalette } from "../lib/commands";
import { useQueue } from "../lib/queue";
import clsx from "clsx";
import { useI18n } from "../lib/i18n";
import type { ReactNode } from "react";

const NAV = [
  { to: "/", label: "workspace", icon: "house" },
  { to: "/print", label: "quickPrint", icon: "print" },
  { to: "/queue", label: "printQueue", icon: "layers" },
  { to: "/price", label: "priceDesk", icon: "calculator" },
  { to: "/resources", label: "resources", icon: "folder" },
  { to: "/docs", label: "docs", icon: "book" },
  { to: "/support", label: "support", icon: "heart" },
  { to: "/about", label: "about", icon: "circle-info" },
] as const;

function NavItem({ to, label, icon, badge, end, onClick }: {
  to: string;
  label: string;
  icon: string;
  badge?: number;
  end?: boolean;
  onClick?: () => void;
}) {
  const { t } = useI18n();
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      className={({ isActive }) =>
        clsx(
          "flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-snappy",
          isActive
            ? "bg-[rgba(156,28,38,0.08)] text-[color:var(--brand)] font-semibold"
            : "hover:bg-[rgba(26,26,27,0.04)]"
        )
      }
    >
      <Icon name={icon} />
      <span className="flex-1">{t(label as never)}</span>
      {badge ? (
        <span
          className="min-w-5 h-5 px-1 rounded-full text-[10px] font-semibold text-white flex items-center justify-center num"
          style={{ background: "var(--brand)" }}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </NavLink>
  );
}

export function AppShell({
  children,
  onOpenModal,
}: {
  children: ReactNode;
  onOpenModal: (id: string) => void;
}) {
  const loc = useLocation();
  const nav = useNavigate();
  const palette = useCommandPalette();
  const { t } = useI18n();
  const { jobs } = useQueue();
  const queueCount = jobs.length;
  const currentTitle = t(NAV.find((n) => loc.pathname.startsWith(n.to) && (n.to !== "/" || loc.pathname === "/"))?.label ?? "workspace");
  const onQuickPrintPage = loc.pathname === "/print";
  const runPrimaryAction = () => {
    if (onQuickPrintPage) {
      window.dispatchEvent(new CustomEvent("rekaluna:print-sheet"));
      return;
    }
    nav("/print");
  };
  const primaryActionLabel = onQuickPrintPage ? t("printSheet") : t("quickPrint");

  return (
    <div className="min-h-full">
      {/* Desktop sidebar */}
      <aside
        className="hidden md:flex fixed inset-y-0 left-0 w-60 border-r flex-col z-30"
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}
      >
        <button
          onClick={() => nav("/")}
          className="px-5 py-5 flex items-center gap-2.5 text-left"
        >
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold" style={{ background: "var(--brand)" }}>
            <Icon name="print" />
          </div>
          <div>
            <div className="font-bold tracking-tight leading-none">Rekaluna</div>
            <div className="text-[11px] text-muted mt-0.5">{t("printWorkspace")}</div>
          </div>
        </button>
        <nav className="px-3 flex-1">
          <div className="px-2 pt-2 pb-1 label">{t("navigate")}</div>
          <ul className="space-y-0.5">
            {NAV.map((n) => (
              <li key={n.to}>
                <NavItem
                  to={n.to}
                  label={n.label}
                  icon={n.icon}
                  end={n.to === "/"}
                  badge={n.to === "/queue" ? queueCount : undefined}
                />
              </li>
            ))}
          </ul>
          <div className="px-2 pt-5 pb-1 label">{t("quick")}</div>
          <button
            onClick={() => palette.open()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[rgba(26,26,27,0.04)] text-left"
          >
            <Icon name="search" />
            <span className="flex-1">{t("searchCommands")}</span>
            <span className="kbd">Ctrl K</span>
          </button>
        </nav>
        <div className="p-3 border-t" style={{ borderColor: "var(--line)" }}>
          <button
            onClick={() => onOpenModal("settings")}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[rgba(26,26,27,0.04)]"
          >
            <Icon name="gear" />
            {t("settings")}
          </button>
          <div className="px-3 pt-3 text-[11px] text-muted leading-relaxed">
            {t("localFirst")}
          </div>
        </div>
      </aside>

      {/* Content column (mounted once for desktop and mobile) */}
      <div className="md:pl-60 min-h-screen flex flex-col pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* Desktop top bar */}
        <header
          className="hidden md:flex h-14 px-6 border-b items-center gap-3 sticky top-0 z-20"
          style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--canvas) 85%, transparent)", backdropFilter: "blur(8px)" }}
        >
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">{currentTitle}</span>
          </div>
          <div className="flex-1" />
          <button
            onClick={() => palette.open()}
            className="flex items-center gap-2 px-3 h-9 rounded-lg border text-sm text-muted w-[280px] hover:border-[color:var(--brand)] transition-snappy"
            style={{ borderColor: "var(--line)", background: "var(--surface)" }}
          >
            <Icon name="search" size="sm" />
            <span className="flex-1 text-left">{t("searchRekaluna")}</span>
            <span className="kbd">Ctrl K</span>
          </button>
          <button
            onClick={() => nav("/queue")}
            className="btn btn-secondary relative"
            title={t("printQueue")}
          >
            <Icon name="layers" /> {t("printQueue")}
            {queueCount > 0 && (
              <span
                className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full text-[10px] font-semibold text-white flex items-center justify-center num"
                style={{ background: "var(--brand)" }}
              >
                {queueCount > 99 ? "99+" : queueCount}
              </span>
            )}
          </button>
          <button
            onClick={runPrimaryAction}
            className="btn btn-primary"
            title={primaryActionLabel}
          >
            <Icon name="print" /> {primaryActionLabel}
          </button>
          <button
            onClick={() => onOpenModal("settings")}
            className="btn btn-ghost !p-2"
            aria-label={t("settings")}
          >
            <Icon name="gear" />
          </button>
        </header>

        {/* Mobile top bar */}
        <header
          className="md:hidden h-14 px-4 border-b flex items-center gap-3 sticky top-0 z-20"
          style={{ borderColor: "var(--line)", background: "var(--surface)" }}
        >
          <button
            onClick={() => nav("/")}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold shrink-0"
            style={{ background: "var(--brand)" }}
            aria-label={t("workspace")}
          >
            <Icon name="print" />
          </button>
          <div className="font-semibold tracking-tight truncate">{currentTitle}</div>
          <div className="flex-1" />
          {onQuickPrintPage && (
            <button
              onClick={runPrimaryAction}
              className="btn btn-primary !p-2"
              aria-label={t("printSheet")}
              title={t("printSheet")}
            >
              <Icon name="print" />
            </button>
          )}
          <button
            onClick={() => palette.open()}
            className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
            style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            aria-label={t("search")}
          >
            <Icon name="search" />
          </button>
          <button
            onClick={() => onOpenModal("settings")}
            className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
            style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            aria-label={t("settings")}
          >
            <Icon name="gear" />
          </button>
        </header>

        <main className="flex-1 px-4 md:px-6 py-4 md:py-6" key={loc.pathname}>
          {children}
        </main>
      </div>

      {/* Mobile FAB */}
      {(loc.pathname === "/" || loc.pathname === "/price") && (
        <button
          onClick={() => nav("/print")}
          className="md:hidden fixed z-30 right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] w-14 h-14 rounded-full text-white shadow-pop flex items-center justify-center active:scale-95 transition-snappy"
          style={{ background: "var(--brand)" }}
          aria-label={t("quickPrint")}
        >
          <Icon name="print" size="lg" />
        </button>
      )}
      {loc.pathname === "/resources" && (
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("rekaluna:add-resource"))}
          className="md:hidden fixed z-30 right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] w-14 h-14 rounded-full text-white shadow-pop flex items-center justify-center active:scale-95 transition-snappy"
          style={{ background: "var(--brand)" }}
          aria-label={t("addResource")}
        >
          <Icon name="plus" size="lg" />
        </button>
      )}

      {/* Mobile bottom nav */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t flex items-stretch"
        style={{ borderColor: "var(--line)", background: "var(--surface)", paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {[
          { to: "/", label: "home", icon: "house" },
          { to: "/print", label: "print", icon: "print" },
          { to: "/queue", label: "queueShort", icon: "layers" },
          { to: "/price", label: "price", icon: "calculator" },
          { to: "/__more", label: "more", icon: "bars" },
        ].map((n) => {
          const isActive = n.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(n.to);
          // "More" opens a sheet instead of navigating
          if (n.to === "/__more") {
            return (
              <button
                key="more"
                onClick={() => onOpenModal("more")}
                className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] text-muted"
              >
                <Icon name="bars" className="text-lg" />
                <span>{t("more")}</span>
              </button>
            );
          }
          return (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === "/"}
              className={clsx(
                "flex-1 flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] transition-snappy relative",
                isActive ? "text-[color:var(--brand)] font-semibold" : "text-muted"
              )}
            >
              <Icon name={n.icon} className="text-lg" />
              <span>{t(n.label as never)}</span>
              {n.to === "/queue" && queueCount > 0 && (
                <span
                  className="absolute top-1 right-[calc(50%-20px)] min-w-4 h-4 px-1 rounded-full text-[9px] font-semibold text-white flex items-center justify-center num"
                  style={{ background: "var(--brand)" }}
                >
                  {queueCount > 99 ? "99+" : queueCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
