import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import { fetchAll, paymentsApi, supabase, type Campaign } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { ageFrom, brl, dateLong, digitsFor, pad, timeLeft, uid } from "../lib/format";
import { errorMessage } from "../lib/errors";
import NumberGrid from "../components/NumberGrid";
import { CampaignImage } from "../components/CampaignCard";
import { ErrorBox, Icon, PageLoader, Progress, Sheet, StatusBadge, useToast } from "../components/ui";

const QUICK = [1, 5, 10, 20];

export default function RaffleDetail() {
  const { slug } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { session, profile } = useAuth();
  const [c, setC] = useState<Campaign | null | undefined>(undefined);
  const [taken, setTaken] = useState<Map<number, "reserved" | "sold">>(new Map());
  const [mode, setMode] = useState<"random" | "manual">("random");
  const [qty, setQty] = useState(5);
  const [custom, setCustom] = useState("");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [img, setImg] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [payReady, setPayReady] = useState<boolean | null>(null);
  const [winner, setWinner] = useState<any>(null);
  const idemKey = useRef<string>("");
  const gallery = useRef<HTMLDivElement>(null);

  const loadNumbers = useCallback(async (id: string) => {
    const rows = await fetchAll<{ number: number; status: "reserved" | "sold" }>((a, b) =>
      supabase.from("campaign_numbers").select("number,status").eq("campaign_id", id).neq("status", "available").order("number").range(a, b));
    const m = new Map<number, "reserved" | "sold">();
    rows.forEach((r) => m.set(r.number, r.status));
    setTaken(m);
    setSel((s) => { const n = new Set([...s].filter((x) => !m.has(x))); return n.size === s.size ? s : n; });
  }, []);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("campaigns").select("*").eq("slug", slug!).maybeSingle();
    if (error) { setErr(errorMessage(error)); setC(null); return; }
    setC((data as Campaign) ?? null);
    if (data) {
      await loadNumbers(data.id);
      if (data.status === "drawn") {
        const { data: w } = await supabase.rpc("public_winners");
        setWinner((w ?? []).find((x: any) => x.campaign_id === data.id) ?? null);
      }
    }
  }, [slug, loadNumbers]);

  useEffect(() => { load(); }, [load]);
  // disponibilidade atualizada a cada 15 s
  useEffect(() => {
    if (!c || c.status !== "published") return;
    const t = setInterval(() => { loadNumbers(c.id); supabase.from("campaigns").select("sold_count,reserved_count").eq("id", c.id).single().then(({ data }) => data && setC((x) => x && ({ ...x, ...data }))); }, 15000);
    return () => clearInterval(t);
  }, [c?.id, c?.status, loadNumbers]);

  useEffect(() => {
    if (session) paymentsApi<{ configured: boolean }>({ action: "config" }).then((r) => setPayReady(r.configured)).catch(() => setPayReady(null));
  }, [session]);

  if (c === undefined) return <PageLoader />;
  if (c === null) return <div className="py-10"><ErrorBox message={err || "Rifa não encontrada."} /><Link to="/rifas" className="btn-ghost mt-4">Ver rifas</Link></div>;

  const available = c.total_numbers - c.sold_count - c.reserved_count;
  const open = c.status === "published" && !!c.draw_date && new Date(c.draw_date) > new Date();
  const count = mode === "manual" ? sel.size : qty;
  const total = count * c.price_cents;
  const maxQ = Math.min(c.max_per_order, available);
  const underAge = profile ? ageFrom(profile.birth_date) < c.min_age : false;

  const toggle = (n: number) => setSel((s) => {
    const x = new Set(s);
    if (x.has(n)) x.delete(n);
    else { if (x.size >= c.max_per_order) { toast(`Máximo de ${c.max_per_order} números por compra.`, "err"); return s; } x.add(n); }
    return x;
  });

  const start = () => {
    if (!session) { nav(`/entrar?volta=${encodeURIComponent(`/rifa/${c.slug}`)}`); return; }
    if (count < 1) { toast("Escolha pelo menos 1 número.", "err"); return; }
    idemKey.current = uid();
    setAgree(false); setErr(""); setConfirm(true);
  };

  const reserve = async () => {
    setBusy(true); setErr("");
    const { data, error } = await supabase.rpc("reserve_numbers", {
      p_campaign: c.id,
      p_numbers: mode === "manual" ? [...sel].sort((a, b) => a - b) : null,
      p_quantity: mode === "random" ? qty : null,
      p_idempotency_key: idemKey.current,
    });
    setBusy(false);
    if (error) {
      setErr(errorMessage(error));
      if (/INDISPON|INSUFIC/.test(error.message)) { idemKey.current = uid(); loadNumbers(c.id); }
      return;
    }
    setConfirm(false);
    nav(`/pedido/${(data as any).order_id}`);
  };

  const scrollTo = (i: number) => { setImg(i); gallery.current?.children[i]?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" }); };

  return (
    <div className="animate-rise pb-28">
      <Link to="/rifas" className="mb-3 inline-flex items-center gap-1 text-sm text-mute"><Icon name="back" className="h-4 w-4" /> Rifas</Link>
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        {/* galeria */}
        <div>
          <div ref={gallery} onScroll={(e) => { const el = e.currentTarget; setImg(Math.round(el.scrollLeft / el.clientWidth)); }}
            className="flex snap-x snap-mandatory overflow-x-auto rounded-[28px] border border-white/10 [scrollbar-width:none]">
            {(c.images.length ? c.images : [""]).map((src, i) => (
              <div key={i} className="aspect-[4/3] w-full shrink-0 snap-start"><CampaignImage src={src || undefined} alt={`${c.prize} — foto ${i + 1}`} className="h-full w-full" /></div>
            ))}
          </div>
          {c.images.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {c.images.map((src, i) => (
                <button key={i} onClick={() => scrollTo(i)} className={`h-16 w-20 shrink-0 overflow-hidden rounded-2xl border-2 ${i === img ? "border-white/70" : "border-transparent opacity-50"}`} aria-label={`Foto ${i + 1}`}>
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* informações */}
        <div>
          <div className="flex flex-wrap items-center gap-2"><span className="text-xs uppercase tracking-wider text-gold-light">{c.category}</span><StatusBadge status={c.status} /></div>
          <h1 className="mt-1 font-display text-[32px] font-bold leading-tight">{c.prize}</h1>
          <p className="mt-1 text-mute">{c.title}</p>

          <div className="mt-5 grid grid-cols-3 gap-2 text-center">
            <div className="card p-3"><p className="text-xs text-mute">Por número</p><p className="mt-0.5 font-bold gold-text">{brl(c.price_cents)}</p></div>
            <div className="card p-3"><p className="text-xs text-mute">Total</p><p className="mt-0.5 font-bold">{c.total_numbers.toLocaleString("pt-BR")}</p></div>
            <div className="card p-3"><p className="text-xs text-mute">Disponíveis</p><p className="mt-0.5 font-bold text-green-300">{available.toLocaleString("pt-BR")}</p></div>
          </div>
          <div className="mt-4"><Progress value={c.sold_count} reserved={c.reserved_count} total={c.total_numbers} /></div>

          <div className="card mt-4 space-y-2 p-4 text-sm">
            <p className="flex gap-2"><Icon name="clock" className="h-4 w-4 shrink-0 text-gold" /><span><b>Sorteio:</b> {dateLong(c.draw_date)}{open && c.draw_date ? ` · faltam ${timeLeft(c.draw_date)}` : ""}</span></p>
            <p className="flex gap-2"><Icon name="dice" className="h-4 w-4 shrink-0 text-gold" /><span><b>Modalidade:</b> Loteria Federal — últimos {digitsFor(c.total_numbers)} algarismos do 1º prêmio (regras completas no regulamento)</span></p>
            <p className="flex gap-2"><Icon name="shield" className="h-4 w-4 shrink-0 text-gold" /><span><b>Autorização:</b> {c.authorization_type} nº {c.authorization_number}</span></p>
          </div>

          {winner && (
            <div className="mt-4 rounded-2xl border border-gold/50 bg-gold/10 p-4">
              <p className="text-sm text-gold-light">Resultado · Concurso {winner.contest_number} da Loteria Federal</p>
              <p className="mt-1 font-display text-3xl font-bold">Nº {pad(winner.winning_number, c.total_numbers)} — {winner.winner_name}</p>
              <p className="mt-1 text-sm text-mute">{winner.explanation}</p>
              <Link to="/ganhadores" className="mt-2 inline-block text-sm text-gold-light underline">Ver auditoria do sorteio</Link>
            </div>
          )}
        </div>
      </div>

      {/* participação */}
      {open && (
        <section className="card mt-6 p-4 sm:p-6" aria-labelledby="part">
          <h2 id="part" className="font-display text-xl font-semibold">Escolha seus números</h2>
          <div className="seg mt-4 grid-cols-2">
            {(["random", "manual"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`seg-btn ${mode === m ? "seg-on" : ""}`}>
                {m === "random" ? "Aleatórios" : "Escolher na grade"}
              </button>
            ))}
          </div>

          {mode === "random" ? (
            <div className="mt-4">
              <div className="grid grid-cols-4 gap-2">
                {QUICK.map((n) => (
                  <button key={n} disabled={n > maxQ} onClick={() => { setQty(n); setCustom(""); }} className={`min-h-[56px] rounded-2xl border text-lg font-bold backdrop-blur-xl transition disabled:opacity-30 ${qty === n && !custom ? "border-white/35 bg-white/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.3)]" : "border-white/10 bg-white/[0.05] text-white/80"}`}>+{n}</button>
                ))}
              </div>
              <label className="label mt-4" htmlFor="custom">Quantidade personalizada (máx. {maxQ})</label>
              <div className="flex items-center gap-2">
                <button className="btn-ghost w-14" onClick={() => { const v = Math.max(1, qty - 1); setQty(v); setCustom(String(v)); }} aria-label="Menos">−</button>
                <input id="custom" inputMode="numeric" value={custom || String(qty)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setCustom(v); const n = Math.min(maxQ, Math.max(1, Number(v) || 1)); setQty(n); }} className="input text-center text-lg font-bold" />
                <button className="btn-ghost w-14" onClick={() => { const v = Math.min(maxQ, qty + 1); setQty(v); setCustom(String(v)); }} aria-label="Mais">+</button>
              </div>
              <p className="mt-2 text-xs text-mute">Os números são sorteados pelo servidor entre os disponíveis no momento da reserva.</p>
            </div>
          ) : (
            <div className="mt-4">
              <NumberGrid total={c.total_numbers} taken={taken} selected={sel} onToggle={toggle} />
              {sel.size > 0 && <button onClick={() => setSel(new Set())} className="mt-3 text-sm text-mute underline">Limpar seleção ({sel.size})</button>}
            </div>
          )}
        </section>
      )}

      <section className="mt-6 grid gap-4 lg:grid-cols-2">
        <details className="card group p-4" open>
          <summary className="cursor-pointer list-none font-semibold">Descrição</summary>
          <div className="prose-rp mt-3 whitespace-pre-line text-sm">{c.description || "—"}</div>
        </details>
        <details className="card p-4">
          <summary className="cursor-pointer list-none font-semibold">Regulamento</summary>
          <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-mute">{c.regulation}</div>
        </details>
        <div className="card p-4 text-sm lg:col-span-2">
          <p className="font-semibold">Organizador</p>
          <p className="mt-2 text-mute">{c.organizer_name} · CPF/CNPJ {c.organizer_document}</p>
          {c.organizer_contact && <p className="text-mute">Contato: {c.organizer_contact}</p>}
          <p className="mt-2 text-xs text-mute">Participação somente para maiores de {c.min_age} anos. Ao participar você concorda com o regulamento e os <Link to="/termos" className="underline">termos de uso</Link>.</p>
        </div>
      </section>

      {/* barra de compra */}
      {open && createPortal(
        <div className="fixed inset-x-0 bottom-[84px] z-30 px-3 md:bottom-5" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
          <div className="bar-glass mx-auto flex max-w-md items-center gap-3 rounded-full border border-white/[0.12] py-2 pl-6 pr-2 shadow-[inset_0_1px_0_rgba(255,255,255,.14),0_20px_40px_-10px_rgba(0,0,0,.9)]">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-mute">{count} número(s)</p>
              <p className="text-xl font-bold gold-text">{brl(total)}</p>
            </div>
            <button onClick={start} disabled={count < 1 || available < 1} className="btn-gold min-w-[150px]">{available < 1 ? "Esgotada" : "PARTICIPAR"}</button>
          </div>
        </div>,
        document.body,
      )}

      <Sheet open={confirm} onClose={() => !busy && setConfirm(false)} title="Confirmar participação">
        <div className="space-y-3 text-sm">
          <div className="flex justify-between"><span className="text-mute">Rifa</span><span className="text-right font-semibold">{c.prize}</span></div>
          <div className="flex justify-between"><span className="text-mute">Números</span><span className="max-w-[60%] text-right font-mono">{mode === "manual" ? [...sel].sort((a, b) => a - b).map((n) => pad(n, c.total_numbers)).join(", ") : `${qty} aleatório(s)`}</span></div>
          <div className="flex justify-between"><span className="text-mute">Valor</span><span className="text-lg font-bold gold-text">{brl(total)}</span></div>
          <p className="rounded-2xl border border-white/10 bg-white/[0.05] p-3 text-mute">Os números ficam reservados por 30 minutos enquanto você paga o Pix. Só viram seus depois da confirmação oficial do Mercado Pago.</p>
          {payReady === false && <ErrorBox message="Pagamento Pix pendente de configuração pelo administrador. As participações ficam bloqueadas até lá — nenhuma cobrança é simulada." />}
          {underAge && <ErrorBox message={`Esta rifa é só para maiores de ${c.min_age} anos.`} />}
          <label className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#F7A823]" />
            <span>Tenho {c.min_age} anos ou mais e li e aceito o regulamento desta rifa e os termos de uso.</span>
          </label>
          {err && <ErrorBox message={err} />}
          <button onClick={reserve} disabled={!agree || busy || underAge || payReady === false} className="btn-gold w-full">{busy ? "Reservando…" : "Confirmar e gerar Pix"}</button>
        </div>
      </Sheet>
    </div>
  );
}
