import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../lib/icons";
import { useCommandPalette } from "../lib/commands";
import clsx from "clsx";
import { useI18n } from "../lib/i18n";
import { EDITOR_PATH, QUICK_PRINT_PATH } from "../lib/routes";
import type { ReactNode } from "react";

const NAV = [
  { to: EDITOR_PATH, label: "editor", icon: "edit" },
  { to: QUICK_PRINT_PATH, label: "quickPrint", icon: "print" },
  { to: "/price", label: "priceDesk", icon: "calculator" },
  { to: "/resources", label: "resources", icon: "folder" },
  { to: "/support", label: "support", icon: "heart" },
  { to: "/about", label: "about", icon: "circle-info" },
] as const;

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
  const currentPath = loc.pathname.replace(/\/+$/, "") || "/";
  const currentTitle =
    t(NAV.find((n) => n.to === currentPath)?.label ?? "editor");
  const onQuickPrintPage = currentPath === QUICK_PRINT_PATH;
  const runPrimaryAction = () => {
    if (onQuickPrintPage) {
      window.dispatchEvent(new CustomEvent("rekaluna:print-sheet"));
      return;
    }
    nav(QUICK_PRINT_PATH);
  };
  const primaryActionLabel = onQuickPrintPage ? t("printSheet") : t("quickPrint");

  if (!onQuickPrintPage && (currentPath === EDITOR_PATH || currentPath.startsWith(`${EDITOR_PATH}/`))) {
    return <div className="editor-app-frame">{children}</div>;
  }

  return (
    <div className="app-shell min-h-screen flex flex-col">
      {/* Desktop layout */}
      <div className="app-desktop hidden md:flex min-h-screen">
        {/* Sidebar */}
        <aside className="app-sidebar w-60 shrink-0 border-r flex flex-col" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
          <div className="px-5 py-5 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold" style={{ background: "var(--brand)" }}>
              <Icon name="print" />
            </div>
            <div>
              <div className="font-bold tracking-tight leading-none">Rekaluna</div>
              <div className="text-[11px] text-muted mt-0.5">{t("printWorkspace")}</div>
            </div>
          </div>
          <nav className="px-3 flex-1">
            <div className="px-2 pt-2 pb-1 label">{t("navigate")}</div>
            <ul className="space-y-0.5">
              {NAV.map((n) => (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    end={n.to === EDITOR_PATH || n.to === QUICK_PRINT_PATH}
                    className={({ isActive }) =>
                      clsx(
                        "flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-snappy",
                        isActive
                          ? "bg-[color:var(--brand-soft)] text-[color:var(--brand)] font-semibold"
                          : "hover:bg-[color:var(--hover)]"
                      )
                    }
                  >
                    <Icon name={n.icon} />
                    <span>{t(n.label)}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="px-2 pt-5 pb-1 label">{t("quick")}</div>
            <button
              onClick={() => palette.open()}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[color:var(--hover)] text-left"
            >
              <Icon name="magnifying-glass" />
              <span className="flex-1">{t("searchCommands")}</span>
              <span className="kbd">Ctrl K</span>
            </button>
          </nav>
          <div className="p-3 border-t" style={{ borderColor: "var(--line)" }}>
            <button
              onClick={() => onOpenModal("settings")}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-[color:var(--hover)]"
            >
              <Icon name="gear" />
              {t("settings")}
            </button>
            <div className="px-3 pt-3 text-[11px] text-muted leading-relaxed">
              {t("localFirst")}
            </div>
          </div>
        </aside>

        {/* Main */}
        <div className="flex-1 flex flex-col min-w-0">
          <header
            className="app-topbar h-14 px-6 border-b flex items-center gap-3 sticky top-0 z-20"
            style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--canvas) 85%, transparent)", backdropFilter: "blur(8px)" }}
          >
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium text-[color:var(--ink)]">{currentTitle}</span>
            </div>
            <div className="flex-1" />
            <button
              onClick={() => palette.open()}
              className="hidden md:flex items-center gap-2 px-3 h-9 rounded-lg border text-sm text-muted w-[280px] hover:border-[color:var(--brand)] transition-snappy"
              style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            >
              <Icon name="search" size="sm" />
              <span className="flex-1 text-left">{t("searchRekaluna")}</span>
              <span className="kbd">Ctrl K</span>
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
          <main className="app-main flex-1 px-6 py-6" key={loc.pathname}>
            {children}
          </main>
        </div>
      </div>

      {/* Mobile layout */}
      <div className="md:hidden flex flex-col min-h-screen pb-[calc(4.25rem+env(safe-area-inset-bottom))]">
        <header className="app-mobile-topbar h-14 px-4 border-b flex items-center gap-3 sticky top-0 z-20" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold" style={{ background: "var(--brand)" }}>
            <Icon name="print" />
          </div>
          <div className="font-semibold tracking-tight">{currentTitle}</div>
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
            className="w-9 h-9 rounded-lg flex items-center justify-center border"
            style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            aria-label={t("search")}
          >
            <Icon name="search" />
          </button>
          <button
            onClick={() => onOpenModal("settings")}
            className="w-9 h-9 rounded-lg flex items-center justify-center border"
            style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            aria-label={t("settings")}
          >
            <Icon name="gear" />
          </button>
        </header>
        <main className="app-mobile-main flex-1 px-4 py-4" key={loc.pathname + ":m"}>
          {children}
        </main>

        {/* FAB */}
        {currentPath === "/price" && (
          <button
            onClick={() => nav(QUICK_PRINT_PATH)}
            className="fixed z-30 right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] w-14 h-14 rounded-full text-white shadow-pop flex items-center justify-center active:scale-95 transition-snappy"
            style={{ background: "var(--brand)" }}
            aria-label={t("quickPrint")}
          >
            <Icon name="print" size="lg" />
          </button>
        )}
        {currentPath === "/resources" && (
          <button
            onClick={() => window.dispatchEvent(new CustomEvent("rekaluna:add-resource"))}
            className="fixed z-30 right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] w-14 h-14 rounded-full text-white shadow-pop flex items-center justify-center active:scale-95 transition-snappy"
            style={{ background: "var(--brand)" }}
            aria-label={t("addImage")}
          >
            <Icon name="plus" size="lg" />
          </button>
        )}

        {/* Bottom nav */}
        <nav
          className="app-bottom-nav fixed bottom-0 inset-x-0 z-30 border-t flex items-stretch"
          style={{ borderColor: "var(--line)", background: "var(--surface)", paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {[
            { to: EDITOR_PATH, label: "home", icon: "house" },
            { to: QUICK_PRINT_PATH, label: "print", icon: "print" },
            { to: "/price", label: "price", icon: "calculator" },
            { to: "/resources", label: "tools", icon: "folder" },
            { to: "/__more", label: "more", icon: "bars" },
          ].map((n) => {
            const isActive = n.to === EDITOR_PATH || n.to === QUICK_PRINT_PATH
              ? currentPath === n.to
              : currentPath.startsWith(n.to);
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
                end={n.to === EDITOR_PATH || n.to === QUICK_PRINT_PATH}
                className={clsx(
                  "flex-1 flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] transition-snappy",
                  isActive ? "text-[color:var(--brand)] font-semibold" : "text-muted"
                )}
              >
                <Icon name={n.icon} className="text-lg" />
                <span>{t(n.label as any)}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
