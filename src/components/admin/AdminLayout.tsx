/**
 * Admin console shell. Tokens live on `.theme-admin` in index.css.
 * Night is the default; Paper is a light theme. The choice is stored
 * on this browser. Nav is grouped (Overview / Operations) with live counts.
 */
import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Users,
  Ticket,
  DoorOpen,
  ScrollText,
  ShieldCheck,
  ArrowLeft,
  Menu,
  Moon,
  Sun,
  Radio,
  TrendingUp,
  Sparkles,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BRAND_NAME } from "@/lib/constants";
import { authClient } from "@/lib/authClient";
import { getAdminStats, listCoachBetaApplicationsBy, listSquadBetaApplications, listStuckPayments } from "@/lib/admin";
import { CommandSearch } from "@/components/admin/CommandSearch";
import { AdminErrorBoundary } from "@/components/admin/AdminUI";
import { AdminPageSkeleton } from "@/components/skeletons/AppSkeletons";

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean; count?: number | string; /** The count people look for first. */ strong?: boolean };

type AdminTheme = "night" | "paper";

const THEME_KEY = "dr-admin-theme";

function useAdminTheme(): [AdminTheme, (next: AdminTheme) => void] {
  const [theme, setTheme] = useState<AdminTheme>(() =>
    window.localStorage.getItem(THEME_KEY) === "paper" ? "paper" : "night",
  );
  useEffect(() => {
    window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);
  return [theme, setTheme];
}

export function AdminLayout() {
  const user = authClient.getSession()?.user;
  const [theme, setTheme] = useAdminTheme();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  // On small screens the sidebar is a drawer: choosing a page closes it.
  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  const stats = useQuery({ queryKey: ["admin-stats"], queryFn: getAdminStats, staleTime: 60_000 });
  const pending = useQuery({
    queryKey: ["admin-coach-beta-applications"],
    queryFn: () => listCoachBetaApplicationsBy("pending"),
    staleTime: 60_000,
  });
  const squad = useQuery({
    queryKey: ["admin-squad-beta", "pending"],
    queryFn: () => listSquadBetaApplications("pending"),
    staleTime: 60_000,
  });

  const stuckPayments = useQuery({
    queryKey: ["admin-payments-stuck"],
    queryFn: listStuckPayments,
    staleTime: 60_000,
  });

  const groups: { label: string; items: NavItem[] }[] = [
    {
      label: "Overview",
      items: [
        { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
        { to: "/admin/growth", label: "Growth", icon: TrendingUp },
        { to: "/admin/features", label: "Features", icon: Sparkles },
        { to: "/admin/users", label: "Users", icon: Users, count: stats.data?.total_users?.toLocaleString("en"), strong: true },
        { to: "/admin/promo", label: "Promo codes", icon: Ticket },
      ],
    },
    {
      label: "Operations",
      items: [
        { to: "/admin/payments", label: "Payments", icon: Wallet, count: stuckPayments.data?.rows.length || undefined },
        { to: "/admin/rooms", label: "Rooms", icon: DoorOpen, count: stats.data?.live_rooms ? `${stats.data.live_rooms} live` : undefined },
        { to: "/admin/chaperon", label: "Chaperon AI", icon: ShieldCheck },
        { to: "/admin/beta", label: "Beta console", icon: Radio, count: pending.data?.pending_count || undefined },
        { to: "/admin/squad", label: "Squad beta", icon: UsersRound, count: squad.data?.counts.pending || undefined },
        { to: "/admin/audit", label: "Audit log", icon: ScrollText },
      ],
    },
  ];

  return (
    <div data-admin-theme={theme} lang="en" dir="ltr" className="theme-admin flex min-h-screen bg-background text-foreground">
      {menuOpen && <div aria-hidden onClick={() => setMenuOpen(false)} className="fixed inset-0 z-30 bg-black/60 lg:hidden" />}
      <aside
        id="admin-menu"
        className={cn(
          "admin-sidebar fixed inset-y-0 left-0 top-0 h-svh max-h-svh w-[264px] shrink-0 flex-col lg:sticky lg:flex lg:w-[252px]",
          menuOpen ? "flex" : "hidden",
        )}
      >
        <div className="relative shrink-0 px-3 pb-2 pt-4">
          <button type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} className="absolute right-5 top-7 z-10 flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground lg:hidden">
            <X className="h-4 w-4" />
          </button>
          <Link
            to="/admin"
            className="admin-brand-card focus-ring flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors"
          >
            <span className="admin-brand-logo flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[11px]">
              <img
                src="/dateroom-logo.png"
                alt=""
                className="h-full w-full object-cover"
                width={40}
                height={40}
              />
            </span>
            <span className="min-w-0">
              <span className="block truncate admin-title text-[1.1875rem] leading-none text-foreground">
                {BRAND_NAME}
              </span>
              <span className="mt-1.5 block text-[11px] font-medium tracking-[0.24em] text-muted-foreground">
                Console
              </span>
            </span>
          </Link>
        </div>
        <div className="shrink-0 px-3 pb-2">
          <CommandSearch />
        </div>
        <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2 pb-2">
          {groups.map((g) => (
            <div key={g.label}>
              <p className="px-3 pb-1 pt-4 text-[11px] font-medium tracking-[0.14em] text-muted-foreground">{g.label}</p>
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn("admin-nav-link focus-ring", isActive && "admin-nav-link-active")
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon className="admin-nav-icon h-4 w-4 shrink-0" aria-hidden />
                      <span className="min-w-0 truncate">{item.label}</span>
                      {item.count !== undefined && (
                        <span
                          className={cn(
                            "ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums",
                            item.strong
                              ? "bg-primary font-bold text-primary-foreground"
                              : isActive
                              ? "bg-primary/15 font-medium text-cream"
                              : "bg-secondary text-muted-foreground",
                          )}
                        >
                          {item.count}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="admin-sidebar-footer shrink-0 space-y-3 border-t border-border px-3 py-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1" role="group" aria-label="Appearance">
            {([
              ["night", Moon, "Night"],
              ["paper", Sun, "Paper"],
            ] as const).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                aria-pressed={theme === id}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs",
                  theme === id ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2.5 px-1">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
              {(user?.email?.[0] ?? "?").toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-foreground">{user?.email}</p>
              <Link to="/home" className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3 w-3" />
                Exit to app
              </Link>
            </div>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background px-3 py-2 lg:hidden">
          <button type="button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="admin-menu" onClick={() => setMenuOpen(true)} className="flex h-10 w-10 items-center justify-center rounded-lg text-foreground hover:bg-secondary">
            <Menu className="h-5 w-5" />
          </button>
          <span className="admin-title text-lg text-foreground">{BRAND_NAME}</span>
          <span className="text-xs text-muted-foreground">Console</span>
        </div>
        <div className="admin-main-inner w-full px-4 py-6 sm:px-8 lg:px-10 lg:py-8">
          <AdminErrorBoundary key={pathname}>
            <Suspense fallback={<AdminPageSkeleton stats={4} rows={4} />}>
              <Outlet />
            </Suspense>
          </AdminErrorBoundary>
        </div>
      </main>
    </div>
  );
}
