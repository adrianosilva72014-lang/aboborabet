import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase, type Campaign } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONFIG } from "../config";
import { brl, dateShort, pad } from "../lib/format";
import { errorMessage } from "../lib/errors";
import CampaignCard, { CampaignImage, CardSkeleton } from "../components/CampaignCard";
import { Empty, ErrorBox, Icon, Progress } from "../components/ui";

type Winner = { draw_id: string; title: string; prize: string; image: string | null; winning_number: number; digits: number; winner_name: string; published_at: string; campaign_slug: string };

function Row({ title, items, to }: { title: string; items: Campaign[]; to?: string }) {
  if (!items.length) return null;
  return (
    <section className="mt-9">
      <div className="mb-3 flex items-end justify-between">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        {to && <Link to={to} className="text-sm text-gold-light">Ver todas</Link>}
      </div>
      <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
        {items.map((c) => <div key={c.id} className="md:contents"><CampaignCard c={c} wide /></div>)}
      </div>
    </section>
  );
}

export default function Home() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [list, setList] = useState<Campaign[] | null>(null);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");

  const load = async () => {
    setErr("");
    const { data, error } = await supabase.from("campaigns").select("*").eq("status", "published").order("published_at", { ascending: false }).limit(60);
    if (error) { setErr(errorMessage(error)); setList([]); return; }
    setList((data ?? []) as Campaign[]);
    const w = await supabase.rpc("public_winners");
    setWinners(((w.data ?? []) as Winner[]).slice(0, 6));
  };
  useEffect(() => { load(); }, []);

  const groups = useMemo(() => {
    const l = list ?? [];
    const featured = l.filter((c) => c.featured)[0] ?? [...l].sort((a, b) => b.sold_count / b.total_numbers - a.sold_count / a.total_numbers)[0];
    return {
      featured,
      popular: [...l].sort((a, b) => b.sold_count - a.sold_count).slice(0, 6),
      recent: l.slice(0, 6),
      closing: [...l].filter((c) => c.draw_date).sort((a, b) => +new Date(a.draw_date!) - +new Date(b.draw_date!)).slice(0, 6),
      cats: Array.from(new Set(l.map((c) => c.category))),
    };
  }, [list]);

  const hour = new Date().getHours();
  const hello = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const first = profile?.full_name?.split(" ")[0];

  return (
    <div className="animate-rise">
      <p className="text-sm text-mute">{hello}{first ? `, ${first}` : ""}</p>
      <h1 className="mt-0.5 font-display text-[34px] font-bold leading-[1.05] sm:text-5xl">Concorra a prêmios <span className="gold-text">exclusivos</span></h1>

      <form onSubmit={(e) => { e.preventDefault(); nav(`/rifas?q=${encodeURIComponent(q)}`); }} className="relative mt-5">
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-mute" />
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input pl-12" placeholder="Buscar prêmio, carro, iPhone…" aria-label="Buscar rifas" />
      </form>

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {(groups.cats.length ? groups.cats : CONFIG.categories).map((c) => (
          <Link key={c} to={`/rifas?categoria=${encodeURIComponent(c)}`} className="chip shrink-0 hover:border-gold/50">{c}</Link>
        ))}
      </div>

      {err && <div className="mt-6"><ErrorBox message={err} onRetry={load} /></div>}

      {/* banner principal */}
      {list === null ? (
        <div className="skeleton mt-6 h-72" />
      ) : groups.featured ? (
        <Link to={`/rifa/${groups.featured.slug}`} className="group relative mt-6 block overflow-hidden rounded-[32px] border border-white/15 shadow-[0_30px_60px_-20px_rgba(255,122,0,.35)]">
          <CampaignImage src={groups.featured.images[0]} alt={groups.featured.prize} className="h-[440px] w-full transition duration-700 group-hover:scale-105 sm:h-[480px]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
          <div className="absolute inset-x-3 bottom-3 rounded-[24px] border border-white/15 bg-black/35 p-4 backdrop-blur-2xl sm:inset-x-5 sm:bottom-5 sm:p-6" style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,.15)" }}>
            <span className="pill-gold !px-3 !py-1 !text-xs">Em destaque</span>
            <h2 className="mt-3 max-w-xl font-display text-[30px] font-bold leading-[1.05] sm:text-5xl">{groups.featured.prize}</h2>
            <p className="mt-1 text-sm text-mute">Sorteio {dateShort(groups.featured.draw_date)} · {brl(groups.featured.price_cents)} por número</p>
            <div className="mt-4 max-w-md"><Progress value={groups.featured.sold_count} reserved={groups.featured.reserved_count} total={groups.featured.total_numbers} /></div>
            <span className="btn-gold mt-4">PARTICIPAR</span>
          </div>
        </Link>
      ) : (
        <div className="mt-6"><Empty title="Nenhuma rifa publicada ainda" text="Assim que uma campanha autorizada for publicada, ela aparece aqui." /></div>
      )}

      {list === null ? (
        <div className="mt-9 grid gap-4 md:grid-cols-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      ) : (
        <>
          <Row title="Populares" items={groups.popular} to="/rifas?ordem=populares" />
          <Row title="Encerram em breve" items={groups.closing} to="/rifas?ordem=encerramento" />
          <Row title="Recém-publicadas" items={groups.recent} to="/rifas" />
        </>
      )}

      {winners.length > 0 && (
        <section className="mt-9">
          <div className="mb-3 flex items-end justify-between"><h2 className="font-display text-xl font-semibold">Últimos ganhadores</h2><Link to="/ganhadores" className="text-sm text-gold-light">Ver todos</Link></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {winners.map((w) => (
              <div key={w.draw_id} className="card flex items-center gap-3 p-3">
                <CampaignImage src={w.image ?? undefined} alt={w.prize} className="h-14 w-14 rounded-2xl" />
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{w.winner_name}</p><p className="truncate text-sm text-mute">{w.prize}</p></div>
                <span className="rounded-lg border border-gold/40 px-2 py-1 font-mono text-gold-light">{pad(w.winning_number, 10 ** w.digits)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="card mt-10 flex items-start gap-3 p-4 text-sm text-mute">
        <Icon name="shield" className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
        <p>Pagamento por Pix confirmado direto pelo Mercado Pago, números travados no banco de dados e sorteio pela Loteria Federal com registro público. Só publicamos campanhas com regulamento e autorização informados.</p>
      </div>
    </div>
  );
}
