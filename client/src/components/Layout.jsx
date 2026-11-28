import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { LayoutDashboard, ListChecks, Columns3, CalendarDays, ChartColumn, History, Settings, Plus, LogOut, Menu as MenuIcon, X, PanelLeftClose, PanelLeft, Sun, Moon } from "lucide-react";
import { m } from "motion/react";
import { Logo, LogoMark, IconButton, Button, cx } from "./ui";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useTaskEditor } from "../context/TaskEditorContext";
import { userApi } from "../lib/api";
import { spring, ease } from "../lib/motion";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/tasks", label: "Tasks", icon: ListChecks },
  { to: "/board", label: "Board", icon: Columns3 },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/analytics", label: "Analytics", icon: ChartColumn },
  { to: "/activity", label: "Activity", icon: History },
];
const SETTINGS = { to: "/settings", label: "Settings", icon: Settings };
const SB_KEY = "tm-sidebar";

function NavItem({ item, collapsed, onNavigate }) {
  const { to, label, icon: Icon } = item;
  return (
    <NavLink to={to} onClick={onNavigate} title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined}
      className={({ isActive }) => cx("relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors", collapsed && "justify-center px-0", isActive ? "font-medium text-ink" : "text-ink-2 hover:bg-sunken/70 hover:text-ink")}>
      {({ isActive }) => (
        <>
          {isActive && <m.span layoutId="nav-active" transition={spring} className="absolute inset-0 rounded-lg bg-surface shadow-s1" />}
          <Icon size={17} strokeWidth={1.8} aria-hidden className="relative" />
          {!collapsed && <span className="relative">{label}</span>}
        </>
      )}
    </NavLink>
  );
}

function SidebarContent({ collapsed = false, onNavigate }) {
  const { user, logout } = useAuth();
  const { openCreate } = useTaskEditor();
  return (
    <div className="flex h-full flex-col px-3 pb-3 pt-5">
      <div className={cx("px-1.5", collapsed && "flex justify-center px-0")}>{collapsed ? <LogoMark size={28} title="TaskMate" /> : <Logo />}</div>
      <Button variant="primary" className={cx("mt-5 w-full", collapsed ? "px-0" : "justify-start")} aria-label="New task" title="New task (N)" onClick={() => { onNavigate?.(); openCreate(); }}>
        <Plus size={16} />{!collapsed && "New task"}
      </Button>
      <nav aria-label="Main" className="mt-5 flex flex-col gap-0.5">
        {NAV.map((item) => <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />)}
      </nav>
      <div className="mt-auto grid gap-2">
        <NavItem item={SETTINGS} collapsed={collapsed} onNavigate={onNavigate} />
        <div className={cx("flex items-center gap-2.5 rounded-xl px-2 py-2", collapsed ? "flex-col" : "bg-sunken/60")}>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-semibold text-accent" aria-hidden>{user?.name?.[0]?.toUpperCase()}</span>
          {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{user?.name}</span><span className="block truncate text-xs text-muted">{user?.email}</span></span>}
          <IconButton label="Sign out" onClick={logout}><LogOut size={16} /></IconButton>
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(SB_KEY) === "1"; } catch { return false; } });
  const { pathname } = useLocation();
  const { openCreate } = useTaskEditor();
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();

  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  // The account's saved theme wins on sign-in, so your choice follows you to another device.
  useEffect(() => { if (user?.preferences?.theme) setTheme(user.preferences.theme); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleSidebar = () => setCollapsed((c) => { const n = !c; try { localStorage.setItem(SB_KEY, n ? "1" : "0"); } catch { /* storage unavailable */ } return n; });

  // "N" opens the new-task form (ignored while typing in a field or holding a modifier key).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest('[role="dialog"]'))) return;
      e.preventDefault();
      openCreate();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openCreate]);

  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  const flipTheme = async () => {
    const next = dark ? "light" : "dark";
    setTheme(next);
    try { const { data } = await userApi.update({ theme: next }); setUser(data.user); } catch { /* applied locally; Settings reports save errors */ }
  };
  const current = [...NAV, SETTINGS].find((n) => pathname.startsWith(n.to))?.label ?? "";

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[var(--sb)_minmax(0,1fr)] lg:transition-[grid-template-columns] lg:duration-300 lg:ease-out-expo" style={{ "--sb": collapsed ? "72px" : "244px" }}>
      <aside className="sticky top-0 hidden h-dvh lg:block"><SidebarContent collapsed={collapsed} /></aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between bg-bg/85 px-4 shadow-[0_1px_0_var(--line)] backdrop-blur lg:hidden">
        <Logo size={24} />
        <div className="flex items-center gap-1">
          <IconButton label="New task" onClick={() => openCreate()}><Plus size={19} /></IconButton>
          <IconButton label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><MenuIcon size={19} /></IconButton>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="anim-fade absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="anim-slide absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-bg shadow-s3">
            <div className="absolute right-2 top-3"><IconButton label="Close menu" onClick={() => setOpen(false)}><X size={18} /></IconButton></div>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <div className="min-w-0 lg:py-3 lg:pr-3">
        <div className="min-h-[calc(100dvh-3.5rem)] bg-surface lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-2xl lg:shadow-s2">
          <div className="sticky top-0 z-10 hidden h-12 items-center justify-between rounded-t-2xl bg-surface/85 px-4 shadow-[0_1px_0_var(--line)] backdrop-blur lg:flex">
            <div className="flex items-center gap-1.5">
              <IconButton label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-pressed={collapsed} onClick={toggleSidebar}>{collapsed ? <PanelLeft size={17} /> : <PanelLeftClose size={17} />}</IconButton>
              <span className="ml-1 text-[13px] font-medium text-ink-2">{current}</span>
            </div>
            <div className="flex items-center gap-1">
              <IconButton label={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={flipTheme}>{dark ? <Sun size={17} /> : <Moon size={17} />}</IconButton>
            </div>
          </div>
          <main className="px-5 pb-20 pt-7 sm:px-8 lg:px-10 lg:pt-9">
            <m.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease }} className="mx-auto max-w-5xl">
              <Outlet />
            </m.div>
          </main>
        </div>
      </div>
    </div>
  );
}
