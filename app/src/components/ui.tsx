import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";

/* ---------- Ícones minimalistas (traço) ---------- */
const P: Record<string, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  ticket: <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4zM14 6v12" />,
  grid: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  trophy: <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />,
  search: <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5" />,
  bell: <path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4" />,
  back: <path d="M15 5l-7 7 7 7" />,
  copy: <path d="M9 9h10v10H9zM5 15V5h10" />,
  check: <path d="M5 12l5 5 9-10" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
  clock: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" />,
  dice: <path d="M4 4h16v16H4zM8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  settings: <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.5-1.5L17 5l-3-1-1 2h-2L10 4 7 5l.5 2.8L6 9.3 4 9l-1 3 2 1v2l-2 1 1 3 2-.3 1.5 1.5L7 23" />,
  logout: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />,
  download: <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />,
  chat: <path d="M4 5h16v11H8l-4 4z" />,
  receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  eye: <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
  install: <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
};
export function Icon({ name, className = "h-5 w-5" }: { name: keyof typeof P | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {P[name]}
    </svg>
  );
}

/* ---------- Progresso ---------- */
export function Progress({ value, total, reserved = 0, showLabel = true }: { value: number; total: number; reserved?: number; showLabel?: boolean }) {
  const pct = total ? Math.min(100, (value / total) * 100) : 0;
  const rpct = total ? Math.min(100 - pct, (reserved / total) * 100) : 0;
  return (
    <div>
      <div className="relative h-2 overflow-hidden rounded-full bg-white/[0.09] shadow-[inset_0_1px_2px_rgba(0,0,0,.5)]">
        <div className="absolute inset-y-0 left-0 origin-left animate-fill rounded-full bg-gold-grad" style={{ width: `${pct}%` }} />
        {rpct > 0 && <div className="absolute inset-y-0 bg-warn/60" style={{ left: `${pct}%`, width: `${rpct}%` }} />}
      </div>
      {showLabel && <div className="mt-1.5 flex justify-between text-xs text-mute"><span>{pct.toFixed(pct < 10 && pct > 0 ? 1 : 0)}% vendido</span><span>{(total - value - reserved).toLocaleString("pt-BR")} disponíveis</span></div>}
    </div>
  );
}

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>;
}

export function PageLoader() {
  return <div className="flex min-h-[50vh] items-center justify-center text-gold"><Spinner className="h-8 w-8" /></div>;
}

export function Empty({ icon = "ticket", title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <div className="glass mb-3 rounded-full p-3 text-gold-light"><Icon name={icon} className="h-6 w-6" /></div>
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-mute">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-bad/30 bg-bad/10 p-4 text-sm text-red-200 backdrop-blur-xl">
      {message}
      {onRetry && <button onClick={onRetry} className="ml-2 font-semibold text-white underline">Tentar de novo</button>}
    </div>
  );
}

export function PageHeader({ title, back, right }: { title: string; back?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      {back && <Link to={back} className="glass grid h-10 w-10 place-items-center rounded-full" aria-label="Voltar"><Icon name="back" /></Link>}
      <h1 className="flex-1 font-display text-[28px] font-bold leading-tight sm:text-[34px]">{title}</h1>
      {right}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const m: Record<string, [string, string]> = {
    pending: ["Pix pendente", "bg-warn/15 text-warn"], paid: ["Confirmado", "bg-ok/15 text-ok"], expired: ["Expirado", "bg-ink-line text-mute"],
    cancelled: ["Cancelado", "bg-ink-line text-mute"], refund_needed: ["Em estorno", "bg-bad/15 text-red-300"], refunded: ["Estornado", "bg-ink-line text-mute"],
    approved: ["Aprovado", "bg-ok/15 text-ok"], in_process: ["Em análise", "bg-warn/15 text-warn"], rejected: ["Recusado", "bg-bad/15 text-red-300"],
    draft: ["Rascunho", "bg-ink-line text-mute"], published: ["Publicada", "bg-ok/15 text-ok"], closed: ["Vendas encerradas", "bg-warn/15 text-warn"],
    drawn: ["Sorteada", "bg-gold/15 text-gold-light"], archived: ["Arquivada", "bg-ink-line text-mute"],
    open: ["Aberto", "bg-warn/15 text-warn"], answered: ["Respondido", "bg-ok/15 text-ok"],
  };
  const [t, c] = m[status] ?? [status, "bg-ink-line text-mute"];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{t}</span>;
}

/* ---------- Modal / Sheet ---------- */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-md sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="safe-bottom glass max-h-[92dvh] w-full max-w-lg animate-rise overflow-y-auto rounded-t-[32px] !bg-[#141414]/80 p-5 sm:rounded-[32px]" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/25 sm:hidden" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 backdrop-blur" aria-label="Fechar"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Toast ---------- */
type ToastT = { id: number; text: string; kind: "ok" | "err" | "info" };
const ToastCtx = createContext<(text: string, kind?: ToastT["kind"]) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastT[]>([]);
  const push = useCallback((text: string, kind: ToastT["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-4 safe-top" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`glass pointer-events-auto max-w-md animate-rise rounded-full px-5 py-3 text-sm ${t.kind === "err" ? "!border-bad/40 !bg-[#3a1111]/70" : t.kind === "ok" ? "!border-ok/40 !bg-[#0f2a17]/70" : "!bg-black/60"}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy"); ta.remove(); return ok;
  }
}
