import { Suspense } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Icon, PageLoader } from "../../components/ui";

const TABS = [
  ["/admin", "chart", "Painel", true], ["/admin/campanhas", "ticket", "Campanhas"], ["/admin/clientes", "user", "Clientes"],
  ["/admin/financeiro", "receipt", "Financeiro"], ["/admin/sorteios", "trophy", "Sorteios"], ["/admin/atendimento", "chat", "Atendimento"],
  ["/admin/auditoria", "shield", "Auditoria"], ["/admin/configuracoes", "settings", "Configurações"],
] as const;

export default function AdminLayout() {
  return (
    <div className="animate-rise">
      <div className="mb-4 flex items-center gap-2"><span className="rounded-full border border-gold/40 px-3 py-1 text-xs text-gold-light">Área administrativa</span></div>
      <nav className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" aria-label="Admin">
        {TABS.map(([to, icon, label, end]) => (
          <NavLink key={to} to={to} end={!!end} className={({ isActive }) => `chip shrink-0 gap-2 ${isActive ? "chip-on" : ""}`}><Icon name={icon} className="h-4 w-4" />{label}</NavLink>
        ))}
      </nav>
      <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
    </div>
  );
}

export function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return <div className="card p-4"><p className="text-xs text-mute">{label}</p><p className={`mt-1 text-2xl font-bold ${tone}`}>{value}</p></div>;
}
