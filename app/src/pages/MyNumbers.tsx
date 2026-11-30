import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, type Order } from "../lib/supabase";
import { brl, dateShort, dateTime, pad } from "../lib/format";
import { errorMessage } from "../lib/errors";
import { CampaignImage } from "../components/CampaignCard";
import { Empty, ErrorBox, Icon, PageHeader, PageLoader, StatusBadge } from "../components/ui";

const TABS = [["paid", "Confirmados"], ["pending", "Pendentes"], ["all", "Histórico"]] as const;

export default function MyNumbers() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("paid");

  const load = async () => {
    setErr("");
    const { data, error } = await supabase.from("orders").select("*, campaigns(title, slug, images, total_numbers, draw_date, status)").order("created_at", { ascending: false }).limit(300);
    if (error) setErr(errorMessage(error));
    setOrders((data ?? []) as Order[]);
  };
  useEffect(() => { load(); }, []);

  const byCampaign = useMemo(() => {
    const m = new Map<string, { camp: Order["campaigns"]; numbers: number[]; orders: Order[] }>();
    (orders ?? []).filter((o) => o.status === "paid").forEach((o) => {
      const g = m.get(o.campaign_id) ?? { camp: o.campaigns, numbers: [], orders: [] };
      g.numbers.push(...o.numbers); g.orders.push(o); m.set(o.campaign_id, g);
    });
    return [...m.values()];
  }, [orders]);

  if (orders === null) return <PageLoader />;
  const pending = orders.filter((o) => o.status === "pending");

  return (
    <div className="animate-rise">
      <PageHeader title="Meus números" />
      <div className="grid grid-cols-3 rounded-xl border border-ink-line bg-ink-2 p-1">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`relative min-h-[44px] rounded-lg text-sm font-semibold ${tab === k ? "bg-gold-grad text-ink" : "text-mute"}`}>
            {l}{k === "pending" && pending.length > 0 && <span className="ml-1 rounded-full bg-warn px-1.5 text-[11px] text-ink">{pending.length}</span>}
          </button>
        ))}
      </div>
      {err && <div className="mt-4"><ErrorBox message={err} onRetry={load} /></div>}

      <div className="mt-5 space-y-4">
        {tab === "paid" && (byCampaign.length ? byCampaign.map((g, i) => (
          <div key={i} className="card overflow-hidden">
            <div className="flex items-center gap-3 p-4">
              <CampaignImage src={g.camp?.images?.[0]} alt="" className="h-14 w-14 rounded-xl" />
              <div className="min-w-0 flex-1">
                <Link to={`/rifa/${g.camp?.slug}`} className="block truncate font-semibold">{g.camp?.title}</Link>
                <p className="text-xs text-mute">Sorteio {dateShort(g.camp?.draw_date)} · {g.numbers.length} número(s)</p>
              </div>
              <StatusBadge status={g.camp?.status ?? "published"} />
            </div>
            <div className="flex flex-wrap gap-1.5 border-t border-ink-line p-4">
              {g.numbers.sort((a, b) => a - b).map((n) => <span key={n} className="rounded-lg border border-gold/40 bg-gold/10 px-2 py-1 font-mono text-sm text-gold-light">{pad(n, g.camp?.total_numbers ?? 100)}</span>)}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-ink-line px-4 py-3">
              {g.orders.map((o) => <Link key={o.id} to={`/comprovante/${o.id}`} className="inline-flex items-center gap-1 text-xs text-mute hover:text-gold-light"><Icon name="receipt" className="h-3.5 w-3.5" /> Comprovante {o.code}</Link>)}
            </div>
          </div>
        )) : <Empty title="Você ainda não tem números confirmados" text="Escolha uma rifa e garanta seus números com Pix." action={<Link to="/rifas" className="btn-gold">Ver rifas</Link>} />)}

        {tab === "pending" && (pending.length ? pending.map((o) => (
          <Link key={o.id} to={`/pedido/${o.id}`} className="card flex items-center gap-3 p-4 hover:border-gold/40">
            <div className="min-w-0 flex-1"><p className="truncate font-semibold">{o.campaigns?.title}</p><p className="text-xs text-mute">{o.quantity} número(s) · expira {dateTime(o.expires_at)}</p></div>
            <div className="text-right"><p className="font-bold gold-text">{brl(o.amount_cents)}</p><span className="text-xs text-warn">Pagar Pix →</span></div>
          </Link>
        )) : <Empty icon="check" title="Nenhum Pix pendente" />)}

        {tab === "all" && (orders.length ? (
          <div className="card divide-y divide-ink-line">
            {orders.map((o) => (
              <Link key={o.id} to={o.status === "paid" ? `/comprovante/${o.id}` : `/pedido/${o.id}`} className="flex items-center gap-3 p-4 hover:bg-ink-3">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{o.campaigns?.title}</p><p className="text-xs text-mute">{o.code} · {dateTime(o.created_at)}</p></div>
                <div className="text-right"><p className="text-sm font-semibold">{brl(o.amount_cents)}</p><StatusBadge status={o.status} /></div>
              </Link>
            ))}
          </div>
        ) : <Empty title="Sem histórico ainda" />)}
      </div>
    </div>
  );
}
