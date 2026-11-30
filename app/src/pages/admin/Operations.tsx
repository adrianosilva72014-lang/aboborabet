import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchAll, paymentsApi, supabase, type Campaign, type Order, type Profile } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import { brl, dateShort, dateTime, downloadText, maskCPF, maskPhone, onlyDigits, pad, toCSV } from "../../lib/format";
import { errorMessage } from "../../lib/errors";
import { Empty, ErrorBox, Icon, PageHeader, PageLoader, Sheet, StatusBadge, useToast } from "../../components/ui";
import { Stat } from "./AdminLayout";

/* ================= CLIENTES ================= */
export function Customers() {
  const [list, setList] = useState<Profile[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => { fetchAll<Profile>((a, b) => supabase.from("profiles").select("*").order("created_at", { ascending: false }).range(a, b)).then(setList); }, []);
  const shown = useMemo(() => (list ?? []).filter((p) => !q || [p.full_name, p.email, p.cpf ?? "", p.phone ?? ""].some((x) => x.toLowerCase().includes(q.toLowerCase().replace(/[.\-()\s]/g, "")) || x.toLowerCase().includes(q.toLowerCase()))), [list, q]);
  if (!list) return <PageLoader />;
  return (
    <div>
      <PageHeader title="Clientes" right={<span className="text-sm text-mute">{list.length}</span>} />
      <input className="input mb-4" placeholder="Buscar por nome, e-mail, CPF ou telefone" value={q} onChange={(e) => setQ(e.target.value)} />
      {!shown.length ? <Empty icon="user" title="Nenhum cliente encontrado" /> : (
        <div className="card divide-y divide-white/[0.07]">
          {shown.slice(0, 300).map((p) => (
            <Link key={p.id} to={`/admin/clientes/${p.id}`} className="flex items-center gap-3 p-4 hover:bg-white/[0.06]">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] font-semibold text-gold">{p.full_name[0]}</div>
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.full_name} {p.role === "admin" && <span className="ml-1 text-xs text-gold-light">admin</span>}</p><p className="truncate text-xs text-mute">{p.email}{p.phone ? ` · ${maskPhone(p.phone)}` : ""}</p></div>
              <span className="text-xs text-mute">{dateShort(p.created_at)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function CustomerDetail() {
  const { id } = useParams();
  const [p, setP] = useState<Profile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  useEffect(() => {
    supabase.from("profiles").select("*").eq("id", id!).single().then(({ data }) => setP(data as Profile));
    supabase.from("orders").select("*, campaigns(title, slug, images, total_numbers, draw_date, status)").eq("user_id", id!).order("created_at", { ascending: false }).then(({ data }) => setOrders((data ?? []) as Order[]));
    supabase.from("support_tickets").select("*").eq("user_id", id!).order("created_at", { ascending: false }).then(({ data }) => setTickets(data ?? []));
  }, [id]);
  if (!p) return <PageLoader />;
  const paid = orders.filter((o) => o.status === "paid");
  return (
    <div>
      <PageHeader title={p.full_name} back="/admin/clientes" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Total pago" value={brl(paid.reduce((s, o) => s + o.amount_cents, 0))} tone="gold-text" />
        <Stat label="Pedidos pagos" value={String(paid.length)} />
        <Stat label="Números" value={String(paid.reduce((s, o) => s + o.quantity, 0))} />
      </div>
      <div className="card mt-4 grid gap-3 p-4 text-sm sm:grid-cols-2">
        <p><span className="text-mute">CPF:</span> {p.cpf ? maskCPF(p.cpf) : "—"}</p><p><span className="text-mute">Nascimento:</span> {p.birth_date ? dateShort(p.birth_date + "T12:00:00") : "—"}</p>
        <p><span className="text-mute">E-mail:</span> {p.email}</p>
        <p><span className="text-mute">Telefone:</span> {p.phone ? <a className="text-gold-light" href={`https://wa.me/55${onlyDigits(p.phone)}`} target="_blank" rel="noopener">{maskPhone(p.phone)}</a> : "—"}</p>
        <p><span className="text-mute">Cadastro:</span> {dateTime(p.created_at)}</p><p><span className="text-mute">Perfil:</span> {p.role}</p>
      </div>
      <p className="mb-2 mt-6 font-semibold">Participações</p>
      {!orders.length ? <Empty title="Sem pedidos" /> : (
        <div className="card divide-y divide-white/[0.07]">
          {orders.map((o) => (
            <div key={o.id} className="flex items-center gap-3 p-4 text-sm">
              <div className="min-w-0 flex-1"><p className="truncate">{o.campaigns?.title}</p><p className="font-mono text-xs text-mute">{o.code} · {o.numbers.map((n) => pad(n, o.campaigns?.total_numbers ?? 100)).join(" ")}</p></div>
              <div className="text-right"><p>{brl(o.amount_cents)}</p><StatusBadge status={o.status} /></div>
            </div>
          ))}
        </div>
      )}
      {tickets.length > 0 && <><p className="mb-2 mt-6 font-semibold">Atendimentos</p><div className="space-y-2">{tickets.map((t) => <div key={t.id} className="card p-3 text-sm"><div className="flex justify-between"><b>{t.subject}</b><StatusBadge status={t.status} /></div><p className="text-mute">{t.message}</p></div>)}</div></>}
    </div>
  );
}

/* ================= FINANCEIRO ================= */
export function Finance() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const status = sp.get("status") ?? "";
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [pays, setPays] = useState<Map<string, any>>(new Map());
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState("");
  const [events, setEvents] = useState<any[]>([]);

  const load = async () => {
    const os = await fetchAll<Order>((a, b) => {
      let x = supabase.from("orders").select("*, campaigns(title, slug, images, total_numbers, draw_date, status)").order("created_at", { ascending: false });
      if (status) x = x.eq("status", status);
      if (from) x = x.gte("created_at", new Date(from + "T00:00:00-03:00").toISOString());
      if (to) x = x.lte("created_at", new Date(to + "T23:59:59-03:00").toISOString());
      return x.range(a, b);
    });
    const ids = os.map((o) => o.id);
    const pm = new Map<string, any>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase.from("payments").select("order_id, provider_payment_id, status, approved_at").in("order_id", ids.slice(i, i + 200));
      (data ?? []).forEach((p) => { const cur = pm.get(p.order_id); if (!cur || p.status === "approved") pm.set(p.order_id, p); });
    }
    const uids = [...new Set(os.map((o) => o.user_id))];
    const ppl = new Map<string, Profile>();
    for (let i = 0; i < uids.length; i += 200) {
      const { data } = await supabase.from("profiles").select("*").in("id", uids.slice(i, i + 200));
      (data ?? []).forEach((p: any) => ppl.set(p.id, p));
    }
    setPays(pm); setPeople(ppl); setOrders(os);
    const ev = await supabase.from("payment_events").select("*").order("created_at", { ascending: false }).limit(20);
    setEvents(ev.data ?? []);
  };
  useEffect(() => { setOrders(null); load(); }, [status, from, to]);

  const shown = useMemo(() => (orders ?? []).filter((o) => {
    if (!q) return true;
    const p = people.get(o.user_id); const pay = pays.get(o.id);
    return [o.code, p?.full_name, p?.cpf, p?.email, pay?.provider_payment_id, o.campaigns?.title].some((x) => x?.toLowerCase().includes(q.toLowerCase()));
  }), [orders, q, people, pays]);

  const sum = (s: string) => shown.filter((o) => o.status === s).reduce((a, o) => a + o.amount_cents, 0);

  const reconcile = async () => {
    setBusy("rec");
    try { const r = await paymentsApi<{ checked: number; results: Record<string, number> }>({ action: "reconcile" }); toast(`Conciliação: ${r.checked} cobrança(s) conferidas no Mercado Pago. ${Object.entries(r.results).map(([k, v]) => `${k}: ${v}`).join(", ")}`, "ok"); load(); }
    catch (e) { toast(errorMessage(e), "err"); }
    setBusy("");
  };
  const refund = async (o: Order) => {
    setBusy(o.id);
    try { await paymentsApi({ action: "refund", order_id: o.id }); toast("Estorno solicitado ao Mercado Pago.", "ok"); load(); }
    catch (e) { toast(errorMessage(e), "err"); }
    setBusy("");
  };
  const check = async (o: Order) => {
    setBusy(o.id);
    try { const r = await paymentsApi<{ order: Order }>({ action: "check", order_id: o.id }); toast(`Pedido ${o.code}: ${r.order.status}`); load(); }
    catch (e) { toast(errorMessage(e), "err"); }
    setBusy("");
  };
  const exportCsv = () => downloadText(`transacoes-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(shown.map((o) => {
    const p = people.get(o.user_id); const pay = pays.get(o.id);
    return { pedido: o.code, campanha: o.campaigns?.title, cliente: p?.full_name, cpf: p?.cpf, email: p?.email, quantidade: o.quantity, valor: (o.amount_cents / 100).toFixed(2).replace(".", ","),
      status: o.status, cobranca_mp: pay?.provider_payment_id ?? "", status_mp: pay?.status ?? "", criado_em: dateTime(o.created_at), pago_em: dateTime(o.paid_at) };
  })));

  return (
    <div>
      <PageHeader title="Financeiro" right={<div className="flex gap-2"><button onClick={reconcile} disabled={busy === "rec"} className="btn-ghost btn-sm"><Icon name="refresh" className="h-4 w-4" /> Conciliar</button><button onClick={exportCsv} className="btn-ghost btn-sm"><Icon name="download" className="h-4 w-4" /> CSV</button></div>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pago (filtro)" value={brl(sum("paid"))} tone="gold-text" />
        <Stat label="Pendente" value={brl(sum("pending"))} tone="text-warn" />
        <Stat label="A estornar" value={brl(sum("refund_needed"))} tone="text-red-300" />
        <Stat label="Transações" value={String(shown.length)} />
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <input className="input sm:col-span-2" placeholder="Pedido, cliente, CPF ou nº da cobrança" value={q} onChange={(e) => setQ(e.target.value)} />
        <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
        <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[["", "Todos"], ["paid", "Pagos"], ["pending", "Pendentes"], ["expired", "Expirados"], ["refund_needed", "A estornar"], ["refunded", "Estornados"], ["cancelled", "Cancelados"]].map(([k, l]) => (
          <button key={k} onClick={() => { const n = new URLSearchParams(sp); k ? n.set("status", k) : n.delete("status"); setSp(n); }} className={`chip ${status === k ? "chip-on" : ""}`}>{l}</button>
        ))}
      </div>
      {!orders ? <PageLoader /> : !shown.length ? <div className="mt-4"><Empty icon="receipt" title="Nenhuma transação" /></div> : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-mute"><tr><th className="p-3">Pedido</th><th className="p-3">Cliente</th><th className="p-3">Cobrança MP</th><th className="p-3 text-right">Valor</th><th className="p-3">Status</th><th className="p-3"></th></tr></thead>
            <tbody className="divide-y divide-white/[0.07]">
              {shown.slice(0, 500).map((o) => { const p = people.get(o.user_id); const pay = pays.get(o.id); return (
                <tr key={o.id}>
                  <td className="p-3"><p className="font-mono">{o.code}</p><p className="text-xs text-mute">{o.campaigns?.title} · {dateTime(o.created_at)}</p></td>
                  <td className="p-3"><Link to={`/admin/clientes/${o.user_id}`} className="hover:text-gold-light">{p?.full_name ?? "—"}</Link></td>
                  <td className="p-3 font-mono text-xs">{pay?.provider_payment_id ?? "—"}<br /><span className="text-mute">{pay?.status}</span></td>
                  <td className="whitespace-nowrap p-3 text-right">{brl(o.amount_cents)}</td>
                  <td className="p-3"><StatusBadge status={o.status} /></td>
                  <td className="whitespace-nowrap p-3 text-right">
                    {o.status === "refund_needed" && <button disabled={busy === o.id} onClick={() => refund(o)} className="btn-gold btn-sm">Estornar</button>}
                    {(o.status === "pending" || o.status === "expired") && pay && <button disabled={busy === o.id} onClick={() => check(o)} className="btn-ghost btn-sm">Consultar</button>}
                  </td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      <details className="card mt-6 p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Últimas notificações do webhook</summary>
        <div className="mt-3 space-y-1 font-mono text-xs text-mute">
          {events.length ? events.map((e) => <p key={e.id}>{dateTime(e.created_at)} · {e.topic} {e.resource_id} · assinatura {e.signature_valid ? "válida" : "inválida"} · {e.result}</p>) : <p>Nenhuma notificação recebida.</p>}
        </div>
      </details>
    </div>
  );
}

/* ================= SORTEIOS ================= */
export function Draws() {
  const toast = useToast();
  const [camps, setCamps] = useState<Campaign[] | null>(null);
  const [draws, setDraws] = useState<any[]>([]);
  const [pick, setPick] = useState<Campaign | null>(null);
  const [contest, setContest] = useState("");
  const [cdate, setCdate] = useState("");
  const [res, setRes] = useState(["", "", "", "", ""]);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const c = await supabase.from("campaigns").select("*").in("status", ["published", "closed", "drawn"]).order("draw_date");
    setCamps((c.data ?? []) as Campaign[]);
    const d = await supabase.from("draws").select("*").order("created_at", { ascending: false });
    setDraws(d.data ?? []);
  };
  useEffect(() => { load(); }, []);
  const run = async () => {
    if (!pick) return;
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("create_draw", { p_campaign: pick.id, p_contest: contest, p_contest_date: cdate, p_results: res });
    setBusy(false); setConfirm(false);
    if (error) return setErr(errorMessage(error));
    toast("Resultado registrado. Confira e publique.", "ok");
    setPick(null); setRes(["", "", "", "", ""]); setContest(""); setCdate(""); load();
  };
  const publish = async (id: string) => {
    const { error } = await supabase.rpc("publish_draw", { p_draw: id });
    if (error) toast(errorMessage(error), "err"); else { toast("Resultado publicado e participantes notificados.", "ok"); load(); }
  };
  if (!camps) return <PageLoader />;
  const pending = camps.filter((c) => c.status !== "drawn");
  const byId = new Map(camps.map((c) => [c.id, c]));
  return (
    <div>
      <PageHeader title="Sorteios" />
      <div className="card p-5">
        <p className="font-semibold">Registrar resultado da Loteria Federal</p>
        <p className="mt-1 text-sm text-mute">Encerre as vendas antes. O sistema calcula o vencedor com a regra do regulamento, grava a prova (hash da lista de números pagos) e bloqueia qualquer alteração posterior.</p>
        <div className="mt-4 space-y-3">
          <select className="input" value={pick?.id ?? ""} onChange={(e) => setPick(byId.get(e.target.value) ?? null)} aria-label="Campanha">
            <option value="">Escolha a campanha</option>
            {pending.map((c) => <option key={c.id} value={c.id}>{c.title} — sorteio {dateShort(c.draw_date)} ({c.status === "published" ? "vendas abertas" : "vendas encerradas"})</option>)}
          </select>
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="input" placeholder="Nº do concurso" value={contest} onChange={(e) => setContest(onlyDigits(e.target.value))} inputMode="numeric" />
            <input className="input" type="date" value={cdate} onChange={(e) => setCdate(e.target.value)} aria-label="Data do concurso" />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {res.map((r, i) => <input key={i} className="input px-2 text-center font-mono" placeholder={`${i + 1}º`} value={r} maxLength={6} inputMode="numeric" onChange={(e) => setRes((x) => x.map((y, j) => (j === i ? onlyDigits(e.target.value) : y)))} aria-label={`${i + 1}º prêmio`} />)}
          </div>
          {err && <ErrorBox message={err} />}
          <button className="btn-gold w-full" disabled={!pick || !contest || !cdate || res.some((r) => !/^\d{5,6}$/.test(r))} onClick={() => setConfirm(true)}>Apurar vencedor</button>
        </div>
      </div>
      <p className="mb-2 mt-6 font-semibold">Histórico</p>
      {!draws.length ? <Empty icon="trophy" title="Nenhum sorteio registrado" /> : (
        <div className="space-y-3">
          {draws.map((d) => { const c = byId.get(d.campaign_id); return (
            <div key={d.id} className="card p-4 text-sm">
              <div className="flex items-center justify-between gap-2"><p className="font-semibold">{c?.title ?? d.campaign_id}</p>{d.published_at ? <StatusBadge status="published" /> : <button onClick={() => publish(d.id)} className="btn-gold btn-sm">Publicar ganhador</button>}</div>
              <p className="mt-2 font-mono text-2xl gold-text">Nº {pad(d.winning_number, c?.total_numbers ?? 100)}</p>
              <p className="text-mute">Concurso {d.contest_number} ({dateShort(d.contest_date + "T12:00:00")}) · prêmios {d.federal_results.join(" / ")}</p>
              <p className="text-mute">{d.explanation}</p>
              <p className="mt-1 break-all font-mono text-xs text-mute">{d.eligible_count} números pagos · SHA-256 {d.eligible_hash}</p>
              <p className="text-xs text-mute">Registrado em {dateTime(d.created_at)}{d.published_at ? ` · publicado em ${dateTime(d.published_at)}` : ""}</p>
              <Link to={`/admin/clientes/${d.winner_user_id}`} className="mt-2 inline-block text-gold-light underline">Ver dados do ganhador</Link>
            </div>
          ); })}
        </div>
      )}
      <Sheet open={confirm} onClose={() => !busy && setConfirm(false)} title="Confirmar apuração">
        <p className="text-sm text-mute">Campanha <b className="text-white">{pick?.title}</b>, concurso {contest} de {cdate && dateShort(cdate + "T12:00:00")}. Prêmios: <span className="font-mono text-white">{res.join(" · ")}</span>.</p>
        <p className="mt-3 rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm text-warn">Esta ação é definitiva: o resultado não pode ser editado nem apagado depois. Confira os números no site oficial da Caixa.</p>
        <button className="btn-gold mt-4 w-full" onClick={run} disabled={busy}>{busy ? "Apurando…" : "Registrar resultado"}</button>
      </Sheet>
    </div>
  );
}

/* ================= ATENDIMENTO ================= */
export function Support() {
  const toast = useToast();
  const [list, setList] = useState<any[] | null>(null);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [reply, setReply] = useState<Record<number, string>>({});
  const [f, setF] = useState("open");
  const load = async () => {
    let q = supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(200);
    if (f) q = q.eq("status", f);
    const { data } = await q;
    const ids = [...new Set((data ?? []).map((t) => t.user_id))];
    const { data: ps } = ids.length ? await supabase.from("profiles").select("*").in("id", ids) : { data: [] };
    setPeople(new Map((ps ?? []).map((p: any) => [p.id, p])));
    setList(data ?? []);
  };
  useEffect(() => { load(); }, [f]);
  const send = async (t: any, e: FormEvent) => {
    e.preventDefault();
    const txt = (reply[t.id] ?? "").trim();
    if (!txt) return;
    const { error } = await supabase.from("support_tickets").update({ admin_reply: txt, status: "answered", replied_at: new Date().toISOString() }).eq("id", t.id);
    if (error) toast(errorMessage(error), "err"); else { toast("Resposta enviada.", "ok"); load(); }
  };
  const close = async (t: any) => { await supabase.from("support_tickets").update({ status: "closed" }).eq("id", t.id); load(); };
  return (
    <div>
      <PageHeader title="Atendimento" />
      <div className="mb-4 flex gap-2">{[["open", "Abertos"], ["answered", "Respondidos"], ["closed", "Fechados"], ["", "Todos"]].map(([k, l]) => <button key={k} onClick={() => setF(k)} className={`chip ${f === k ? "chip-on" : ""}`}>{l}</button>)}</div>
      {!list ? <PageLoader /> : !list.length ? <Empty icon="chat" title="Nenhum chamado" /> : (
        <div className="space-y-3">
          {list.map((t) => { const p = people.get(t.user_id); return (
            <div key={t.id} className="card p-4 text-sm">
              <div className="flex items-center justify-between gap-2"><p className="font-semibold">{t.subject}</p><StatusBadge status={t.status} /></div>
              <p className="text-xs text-mute"><Link to={`/admin/clientes/${t.user_id}`} className="hover:text-gold-light">{p?.full_name}</Link> · {p?.email} · {dateTime(t.created_at)}</p>
              <p className="mt-2 whitespace-pre-line">{t.message}</p>
              {t.admin_reply && <p className="mt-2 rounded-lg bg-white/[0.06] p-2 text-mute">Resposta: {t.admin_reply}</p>}
              {t.status !== "closed" && (
                <form onSubmit={(e) => send(t, e)} className="mt-3 flex gap-2">
                  <input className="input" placeholder="Escreva a resposta" value={reply[t.id] ?? ""} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} />
                  <button className="btn-gold btn-sm">Responder</button>
                  <button type="button" onClick={() => close(t)} className="btn-ghost btn-sm">Fechar</button>
                </form>
              )}
            </div>
          ); })}
        </div>
      )}
    </div>
  );
}

/* ================= AUDITORIA ================= */
export function Audit() {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(300).then(({ data }) => setList(data ?? [])); }, []);
  if (!list) return <PageLoader />;
  return (
    <div>
      <PageHeader title="Auditoria" />
      <p className="mb-3 text-sm text-mute">Registro imutável de ações: campanhas, reservas, pagamentos, estornos e sorteios.</p>
      {!list.length ? <Empty icon="shield" title="Sem registros" /> : (
        <div className="card divide-y divide-white/[0.07] font-mono text-xs">
          {list.map((a) => (
            <div key={a.id} className="p-3"><span className="text-mute">{dateTime(a.created_at)}</span> · <span className="text-gold-light">{a.action}</span> · {a.entity} {a.entity_id?.slice(0, 8)}
              {a.data && <span className="block break-all text-mute">{JSON.stringify(a.data).slice(0, 240)}</span>}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= CONFIGURAÇÕES ================= */
export function Settings() {
  const toast = useToast();
  const { platform } = useAuth();
  const [v, setV] = useState({ name: platform.name, support_whatsapp: platform.support_whatsapp, support_email: platform.support_email });
  const [pay, setPay] = useState<{ configured: boolean; webhook_secret: boolean } | null>(null);
  useEffect(() => { paymentsApi({ action: "config" }).then(setPay).catch(() => setPay(null)); }, []);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { data } = await supabase.from("app_settings").select("value").eq("key", "platform").single();
    const { error } = await supabase.from("app_settings").update({ value: { ...(data?.value ?? {}), ...v }, updated_at: new Date().toISOString() }).eq("key", "platform");
    if (error) toast(errorMessage(error), "err"); else toast("Configurações salvas. Recarregue para ver o novo nome.", "ok");
  };
  const hook = "https://byjcknmrprwiyswgklda.supabase.co/functions/v1/mp-webhook";
  return (
    <div className="max-w-2xl space-y-5">
      <PageHeader title="Configurações" />
      <form onSubmit={save} className="card space-y-4 p-5">
        <p className="font-semibold">Plataforma</p>
        <div><label className="label" htmlFor="s-n">Nome da plataforma</label><input id="s-n" className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
        <div><label className="label" htmlFor="s-w">WhatsApp de atendimento</label><input id="s-w" className="input" value={v.support_whatsapp} onChange={(e) => setV({ ...v, support_whatsapp: e.target.value })} /></div>
        <div><label className="label" htmlFor="s-e">E-mail de atendimento</label><input id="s-e" className="input" type="email" value={v.support_email} onChange={(e) => setV({ ...v, support_email: e.target.value })} /></div>
        <button className="btn-gold">Salvar</button>
      </form>
      <div className="card space-y-3 p-5 text-sm">
        <p className="font-semibold">Pagamento Pix — Mercado Pago</p>
        <p>Access Token: {pay === null ? "verificando…" : pay.configured ? <b className="text-ok">configurado</b> : <b className="text-warn">pendente</b>}</p>
        <p>Assinatura do webhook: {pay === null ? "—" : pay.webhook_secret ? <b className="text-ok">configurada</b> : <b className="text-warn">pendente</b>}</p>
        <ol className="list-decimal space-y-1 pl-5 text-mute">
          <li>Crie a conta e a aplicação em mercadopago.com.br/developers (Suas integrações → Criar aplicação → Checkout Transparente / Pagamentos online).</li>
          <li>Ative o Pix na conta (cadastre uma chave Pix no Mercado Pago).</li>
          <li>Copie o <b>Access Token de produção</b> e cadastre no Supabase como segredo <code>MP_ACCESS_TOKEN</code>.</li>
          <li>Em Webhooks, cadastre a URL abaixo com o evento <b>Pagamentos</b> e copie a assinatura secreta para o segredo <code>MP_WEBHOOK_SECRET</code>.</li>
        </ol>
        <div className="break-all rounded-2xl bg-white/[0.06] p-3 font-mono text-xs">{hook}</div>
        <p className="text-xs text-mute">Por segurança, os segredos nunca passam pelo navegador: são cadastrados direto no painel do Supabase (Edge Functions → Secrets).</p>
      </div>
    </div>
  );
}
