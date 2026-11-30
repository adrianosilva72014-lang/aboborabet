import { Suspense } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Icon, PageLoader } from "./ui";

const TABS = [
  { to: "/", label: "Início", icon: "home", end: true },
  { to: "/rifas", label: "Rifas", icon: "ticket" },
  { to: "/meus-numeros", label: "Números", icon: "grid" },
  { to: "/ganhadores", label: "Ganhadores", icon: "trophy" },
  { to: "/perfil", label: "Perfil", icon: "user" },
];

export function Logo({ small = false }: { small?: boolean }) {
  const { platform } = useAuth();
  return (
    <Link to="/" className="flex shrink-0 items-center gap-2" aria-label={platform.name}>
      <img src="/logo.png" alt="" className={small ? "h-8 w-auto" : "h-10 w-auto drop-shadow-[0_0_12px_rgba(255,122,0,.35)]"} />
      <span className="hidden font-display text-lg font-bold tracking-wide gold-text sm:inline">{platform.name}</span>
    </Link>
  );
}

export default function Layout() {
  const { session, isAdmin, unread } = useAuth();
  const loc = useLocation();
  return (
    <div className="min-h-dvh">
      {/* topo */}
      <header className="bar-glass safe-top sticky top-0 z-40 border-b border-white/[0.07]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Logo />
          <nav className="ml-6 hidden flex-1 items-center gap-1 md:flex">
            {TABS.map((t) => (
              <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `rounded-full px-4 py-2 text-sm transition ${isActive ? "bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)]" : "text-white/60 hover:text-white"}`}>{t.to === "/meus-numeros" ? "Meus números" : t.label}</NavLink>
            ))}
            {isAdmin && <NavLink to="/admin" className="btn-ghost btn-sm ml-2">Admin</NavLink>}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {isAdmin && <Link to="/admin" className="btn-ghost btn-sm !min-h-[34px] !px-3 text-xs md:hidden">Admin</Link>}
            {session ? (
              <Link to="/perfil/notificacoes" className="glass relative grid h-10 w-10 place-items-center rounded-full" aria-label={`Notificações${unread ? `, ${unread} novas` : ""}`}>
                <Icon name="bell" />
                {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold text-ink">{unread > 9 ? "9+" : unread}</span>}
              </Link>
            ) : (
              <Link to={`/entrar?volta=${encodeURIComponent(loc.pathname)}`} className="btn-gold btn-sm">Entrar</Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-36 pt-5 md:pb-16">
        <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
      </main>

      {/* barra inferior (celular) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 px-3 md:hidden" style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }} aria-label="Navegação principal">
        <div className="bar-glass mx-auto grid max-w-md grid-cols-5 rounded-full border border-white/[0.12] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,.14),0_20px_40px_-10px_rgba(0,0,0,.9)]">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-medium transition ${isActive ? "bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.28)]" : "text-white/55"}`}>
              {({ isActive }) => (<>
                <Icon name={t.icon} className={`h-[22px] w-[22px] ${isActive ? "text-gold-light" : ""}`} />
                {t.label}
              </>)}
            </NavLink>
          ))}
        </div>
      </nav>

      <footer className="mx-auto hidden max-w-6xl border-t border-white/[0.06] px-4 py-8 text-sm text-mute md:flex md:gap-6">
        <Link to="/termos" className="hover:text-white">Termos de uso</Link>
        <Link to="/privacidade" className="hover:text-white">Política de privacidade</Link>
        <Link to="/perfil/atendimento" className="hover:text-white">Atendimento</Link>
        <span className="ml-auto">Participação permitida somente para maiores de 18 anos.</span>
      </footer>
    </div>
  );
}

export function RequireAuth({ children }: { children: JSX.Element }) {
  const { session, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <PageLoader />;
  if (!session) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return children;
}

export function RequireAdmin({ children }: { children: JSX.Element }) {
  const { session, profile, loading } = useAuth();
  if (loading || (session && !profile)) return <PageLoader />;
  if (!session) return <Navigate to="/entrar?volta=/admin" replace />;
  if (profile?.role !== "admin") return <Navigate to="/" replace />;
  return children;
}
