import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { paymentsApi, supabase, type Campaign, type Order } from "../../lib/supabase";
import { brl, dateShort, dateTime } from "../../lib/format";
import { errorMessage } from "../../lib/errors";
import { ErrorBox, PageLoader, StatusBadge } from "../../components/ui";
import { Stat } from "./AdminLayout";

type D = { campaigns_total: number; campaigns_active: number; campaigns_closed: number; participants: number; customers: number; sales_confirmed: number;
  numbers_sold: number; pending_payments: number; refunds_needed: number; gross_cents: number; daily: { day: string; cents: number }[] };

function Bars({ data }: { data: D["daily"] }) {
  const max = Math.max(1, ...data.map((d) => d.cents));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div className="flex h-44 items-end gap-[3px]" role="img" aria-label="Vendas confirmadas por dia nos últimos 30 dias">
        {data.map((d, i) => (
          <div key={d.day} className="relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <div className={`w-full rounded-t ${hover === i ? "bg-gold-light" : "bg-gold/70"}`} style={{ height: `${Math.max(d.cents ? 3 : 1, (d.cents / max) * 100)}%`, opacity: d.cents ? 1 : 0.25 }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-mute">
        <span>{dateShort(data[0]?.day + "T12:00:00")}</span>
        <span className="text-white">{hover !== null ? `${dateShort(data[hover].day + "T12:00:00")}: ${brl(data[hover].cents)}` : "Passe o dedo/mouse nas barras"}</span>
        <span>hoje</span>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [d, setD] = useState<D | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [camps, setCamps] = useState<Campaign[]>([]);
  const [pay, setPay] = useState<{ configured: boolean; webhook_secret: boolean } | null>(null);
  const [err, setErr] = useState("");
  const load = async () => {
    setErr("");
    const r = await supabase.rpc("admin_dashboard");
    if (r.error) { setErr(errorMessage(r.error)); return; }
    setD(r.data as D);
    const o = await supabase.from("orders").select("*, campaigns(title, slug, images, total_numbers, draw_date, status)").order("created_at", { ascending: false }).limit(10);
    setOrders((o.data ?? []) as Order[]);
    const c = await supabase.from("campaigns").select("*").in("status", ["published", "closed", "drawn"]).order("created_at", { ascending: false }).limit(20);
    setCamps((c.data ?? []) as Campaign[]);
    paymentsApi({ action: "config" }).then(setPay).catch(() => setPay(null));
  };
  useEffect(() => { load(); }, []);
  if (err) return <ErrorBox message={err} onRetry={load} />;
  if (!d) return <PageLoader />;
  return (
    <div className="space-y-6">
      {pay && !pay.configured && (
        <div className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
          <b className="text-warn">Pagamento Pix pendente de configuração.</b>
          <p className="mt-1 text-mute">Nenhuma cobrança pode ser gerada até você cadastrar o Access Token do Mercado Pago. Veja <Link to="/admin/configuracoes" className="text-gold-light underline">Configurações</Link>.</p>
        </div>
      )}
      {pay?.configured && !pay.webhook_secret && <div className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm text-warn">Webhook sem assinatura secreta: as notificações serão recusadas. A confirmação ainda acontece pela consulta automática, mas cadastre o MP_WEBHOOK_SECRET.</div>}
      {d.refunds_needed > 0 && <Link to="/admin/financeiro?status=refund_needed" className="block rounded-2xl border border-bad/40 bg-bad/10 p-4 text-sm text-red-200">{d.refunds_needed} pagamento(s) precisam de estorno →</Link>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Faturamento bruto" value={brl(d.gross_cents)} tone="gold-text" />
        <Stat label="Vendas confirmadas" value={d.sales_confirmed.toLocaleString("pt-BR")} />
        <Stat label="Pagamentos pendentes" value={d.pending_payments.toLocaleString("pt-BR")} tone="text-warn" />
        <Stat label="Participantes" value={d.participants.toLocaleString("pt-BR")} />
        <Stat label="Números vendidos" value={d.numbers_sold.toLocaleString("pt-BR")} />
        <Stat label="Clientes cadastrados" value={d.customers.toLocaleString("pt-BR")} />
        <Stat label="Campanhas ativas" value={String(d.campaigns_active)} tone="text-ok" />
        <Stat label="Encerradas / total" value={`${d.campaigns_closed} / ${d.campaigns_total}`} />
      </div>
      <div className="card p-5"><p className="mb-4 font-semibold">Vendas confirmadas — 30 dias</p><Bars data={d.daily} /></div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <div className="flex items-center justify-between p-4"><p className="font-semibold">Últimas transações</p><Link to="/admin/financeiro" className="text-sm text-gold-light">Ver todas</Link></div>
          <div className="divide-y divide-white/[0.07] border-t border-white/10">
            {orders.length ? orders.map((o) => (
              <div key={o.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate">{o.campaigns?.title}</p><p className="text-xs text-mute">{o.code} · {dateTime(o.created_at)}</p></div>
                <div className="text-right"><p>{brl(o.amount_cents)}</p><StatusBadge status={o.status} /></div>
              </div>
            )) : <p className="p-4 text-sm text-mute">Sem transações ainda.</p>}
          </div>
        </div>
        <div className="card">
          <div className="flex items-center justify-between p-4"><p className="font-semibold">Campanhas</p><Link to="/admin/campanhas/nova" className="text-sm text-gold-light">+ Nova</Link></div>
          <div className="divide-y divide-white/[0.07] border-t border-white/10">
            {camps.length ? camps.map((c) => (
              <Link key={c.id} to={`/admin/campanhas/${c.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-white/[0.06]">
                <div className="min-w-0 flex-1"><p className="truncate">{c.title}</p><p className="text-xs text-mute">{c.sold_count}/{c.total_numbers} vendidos · sorteio {dateShort(c.draw_date)}</p></div>
                <StatusBadge status={c.status} />
              </Link>
            )) : <p className="p-4 text-sm text-mute">Nenhuma campanha ativa.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
