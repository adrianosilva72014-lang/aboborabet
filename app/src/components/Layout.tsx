import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Icon, PageLoader } from "./ui";

const TABS = [
  { to: "/", label: "Início", icon: "home", end: true },
  { to: "/rifas", label: "Rifas", icon: "ticket" },
  { to: "/meus-numeros", label: "Meus números", icon: "grid" },
  { to: "/ganhadores", label: "Ganhadores", icon: "trophy" },
  { to: "/perfil", label: "Perfil", icon: "user" },
];

export function Logo({ small = false }: { small?: boolean }) {
  const { platform } = useAuth();
  return (
    <Link to="/" className="flex items-center gap-2" aria-label={platform.name}>
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-gold-grad text-ink shadow-gold">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d="M12 2l2.6 6.2L21 9l-5 4.4L17.5 20 12 16.6 6.5 20 8 13.4 3 9l6.4-.8z" /></svg>
      </span>
      {!small && <span className="font-display text-lg font-bold tracking-wide gold-text">{platform.name}</span>}
    </Link>
  );
}

export default function Layout() {
  const { session, isAdmin, unread } = useAuth();
  const loc = useLocation();
  return (
    <div className="min-h-dvh bg-ink">
      {/* topo */}
      <header className="safe-top sticky top-0 z-40 border-b border-ink-line/60 bg-ink/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Logo />
          <nav className="ml-6 hidden flex-1 items-center gap-1 md:flex">
            {TABS.map((t) => (
              <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm transition ${isActive ? "text-gold-light" : "text-mute hover:text-white"}`}>{t.label}</NavLink>
            ))}
            {isAdmin && <NavLink to="/admin" className="ml-2 rounded-lg border border-gold/40 px-3 py-1.5 text-sm text-gold-light">Admin</NavLink>}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {isAdmin && <Link to="/admin" className="rounded-lg border border-gold/40 px-2.5 py-1 text-xs text-gold-light md:hidden">Admin</Link>}
            {session ? (
              <Link to="/perfil/notificacoes" className="relative grid h-10 w-10 place-items-center rounded-full border border-ink-line bg-ink-2" aria-label={`Notificações${unread ? `, ${unread} novas` : ""}`}>
                <Icon name="bell" />
                {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold text-ink">{unread > 9 ? "9+" : unread}</span>}
              </Link>
            ) : (
              <Link to={`/entrar?volta=${encodeURIComponent(loc.pathname)}`} className="btn-gold btn-sm">Entrar</Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-32 pt-5 md:pb-16">
        <Outlet />
      </main>

      {/* barra inferior (celular) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-ink-line/70 bg-ink/90 backdrop-blur-xl md:hidden" aria-label="Navegação principal">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] transition ${isActive ? "text-gold-light" : "text-mute"}`}>
              {({ isActive }) => (<>
                <span className={`grid h-7 w-12 place-items-center rounded-full transition ${isActive ? "bg-gold/15" : ""}`}><Icon name={t.icon} className="h-[22px] w-[22px]" /></span>
                {t.label}
              </>)}
            </NavLink>
          ))}
        </div>
      </nav>

      <footer className="mx-auto hidden max-w-6xl border-t border-ink-line px-4 py-8 text-sm text-mute md:flex md:gap-6">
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
