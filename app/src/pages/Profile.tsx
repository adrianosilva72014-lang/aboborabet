import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase, type Payment } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { brl, dateShort, dateTime, hideCPF, maskPhone, onlyDigits } from "../lib/format";
import { errorMessage } from "../lib/errors";
import { Empty, ErrorBox, Icon, PageHeader, PageLoader, StatusBadge, useToast } from "../components/ui";

/* ---------- instalação PWA ---------- */
let deferred: any = null;
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });

function InstallCard() {
  const [can, setCan] = useState(!!deferred);
  const [ios, setIos] = useState(false);
  const standalone = typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone);
  useEffect(() => {
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const h = (e: Event) => { e.preventDefault(); deferred = e; setCan(true); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  if (standalone) return null;
  return (
    <div className="card flex items-center gap-3 p-4">
      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gold/15 text-gold"><Icon name="install" /></div>
      <div className="flex-1 text-sm">
        <p className="font-semibold">Instalar o aplicativo</p>
        <p className="text-mute">{ios ? "No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”." : can ? "Adicione à tela inicial do celular." : "Abra no navegador do celular para instalar."}</p>
      </div>
      {can && !ios && <button className="btn-gold btn-sm" onClick={async () => { deferred?.prompt(); await deferred?.userChoice; deferred = null; setCan(false); }}>Instalar</button>}
    </div>
  );
}

export function ProfileHome() {
  const { profile, isAdmin, signOut, unread } = useAuth();
  const nav = useNavigate();
  if (!profile) return <PageLoader />;
  const items = [
    ["/perfil/dados", "user", "Dados pessoais"],
    ["/meus-numeros", "grid", "Minhas rifas e números"],
    ["/perfil/financeiro", "receipt", "Histórico financeiro e comprovantes"],
    ["/perfil/notificacoes", "bell", `Notificações${unread ? ` (${unread})` : ""}`],
    ["/perfil/atendimento", "chat", "Central de atendimento"],
    ["/redefinir-senha", "settings", "Trocar senha"],
    ["/termos", "shield", "Termos de uso"],
    ["/privacidade", "shield", "Política de privacidade"],
  ];
  return (
    <div className="mx-auto max-w-lg animate-rise">
      <div className="card flex items-center gap-4 p-5">
        <div className="grid h-14 w-14 place-items-center rounded-full border border-white/30 bg-gold-grad font-display text-2xl font-bold text-ink shadow-[inset_0_1px_0_rgba(255,255,255,.5)]">{profile.full_name[0]}</div>
        <div className="min-w-0"><p className="truncate font-semibold">{profile.full_name}</p><p className="truncate text-sm text-mute">{profile.email}</p></div>
      </div>
      {isAdmin && <Link to="/admin" className="btn-gold mt-4 w-full"><Icon name="settings" /> Painel administrativo</Link>}
      <div className="card mt-4 divide-y divide-white/[0.07]">
        {items.map(([to, icon, label]) => (
          <Link key={to} to={to} className="flex min-h-[56px] items-center gap-3 px-4 hover:bg-white/[0.06]"><Icon name={icon} className="h-5 w-5 text-gold" /><span className="flex-1">{label}</span><span className="text-mute">›</span></Link>
        ))}
      </div>
      <div className="mt-4"><InstallCard /></div>
      <button onClick={async () => { await signOut(); nav("/"); }} className="btn-ghost mt-4 w-full"><Icon name="logout" /> Sair</button>
    </div>
  );
}

export function ProfileData() {
  const { profile, refreshProfile } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(maskPhone(profile?.phone ?? ""));
  const isAdminOnly = profile?.role === "admin" && !profile?.cpf;
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (profile) { setName(profile.full_name); setPhone(maskPhone(profile.phone ?? "")); } }, [profile?.id]);
  if (!profile) return <PageLoader />;
  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (name.trim().split(/\s+/).length < 2) return setErr("Informe nome e sobrenome.");
    if (!isAdminOnly && onlyDigits(phone).length < 10) return setErr("Telefone inválido.");
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: onlyDigits(phone) || null }).eq("id", profile.id);
    setBusy(false);
    if (error) setErr(errorMessage(error)); else { toast("Dados atualizados.", "ok"); refreshProfile(); }
  };
  return (
    <div className="mx-auto max-w-lg animate-rise">
      <PageHeader title="Dados pessoais" back="/perfil" />
      <form onSubmit={save} className="card space-y-4 p-5">
        <div><label className="label" htmlFor="pn">Nome completo</label><input id="pn" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label" htmlFor="pp">Telefone</label><input id="pp" className="input" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} inputMode="tel" /></div>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><p className="label">CPF</p><p>{profile.cpf ? hideCPF(profile.cpf) : "—"}</p></div>
          <div><p className="label">Nascimento</p><p>{profile.birth_date ? dateShort(profile.birth_date + "T12:00:00") : "—"}</p></div>
          <div className="col-span-2"><p className="label">E-mail</p><p>{profile.email}</p></div>
        </div>
        <p className="text-xs text-mute">CPF, e-mail e data de nascimento só podem ser alterados pelo atendimento, para proteger sua conta.</p>
        {err && <ErrorBox message={err} />}
        <button className="btn-gold w-full" disabled={busy}>Salvar</button>
      </form>
      <div className="card mt-4 p-5 text-sm text-mute">
        <p className="font-semibold text-white">Seus direitos (LGPD)</p>
        <p className="mt-2">Você pode pedir cópia, correção ou exclusão dos seus dados pela <Link to="/perfil/atendimento" className="text-gold-light underline">central de atendimento</Link>. Registros de compras e sorteios são mantidos pelo prazo exigido em lei.</p>
      </div>
    </div>
  );
}

export function ProfileFinance() {
  const [pays, setPays] = useState<(Payment & { orders?: { code: string; status: string; campaigns?: { title: string } } })[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    supabase.from("payments").select("id, order_id, provider_payment_id, status, amount_cents, approved_at, created_at, expires_at, qr_code, qr_code_base64, ticket_url, orders(code, status, campaigns(title))")
      .order("created_at", { ascending: false }).limit(200)
      .then(({ data, error }) => { if (error) setErr(errorMessage(error)); setPays((data ?? []) as any); });
  }, []);
  if (pays === null) return <PageLoader />;
  const totalPaid = pays.filter((p) => p.status === "approved").reduce((s, p) => s + p.amount_cents, 0);
  return (
    <div className="mx-auto max-w-lg animate-rise">
      <PageHeader title="Histórico financeiro" back="/perfil" />
      {err && <ErrorBox message={err} />}
      <div className="card mb-4 p-4"><p className="text-sm text-mute">Total pago</p><p className="text-2xl font-bold gold-text">{brl(totalPaid)}</p></div>
      {!pays.length ? <Empty icon="receipt" title="Nenhuma transação ainda" /> : (
        <div className="card divide-y divide-white/[0.07]">
          {pays.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.orders?.campaigns?.title ?? "Pedido"}</p>
                <p className="text-xs text-mute">Pix {p.provider_payment_id} · {dateTime(p.created_at)}</p>
                {p.status === "approved" && <Link to={`/comprovante/${p.order_id}`} className="text-xs text-gold-light underline">Ver comprovante</Link>}
                {(p.status === "pending" && p.orders?.status === "pending") && <Link to={`/pedido/${p.order_id}`} className="text-xs text-warn underline">Pagar agora</Link>}
              </div>
              <div className="text-right"><p className="text-sm font-semibold">{brl(p.amount_cents)}</p><StatusBadge status={p.status} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileNotifications() {
  const { refreshUnread } = useAuth();
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => {
    supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100).then(async ({ data }) => {
      setList(data ?? []);
      const ids = (data ?? []).filter((n) => !n.read_at).map((n) => n.id);
      if (ids.length) { await supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids); refreshUnread(); }
    });
  }, []);
  if (list === null) return <PageLoader />;
  return (
    <div className="mx-auto max-w-lg animate-rise">
      <PageHeader title="Notificações" back="/perfil" />
      {!list.length ? <Empty icon="bell" title="Nenhuma notificação" /> : (
        <div className="space-y-2">
          {list.map((n) => (
            <Link key={n.id} to={n.link || "#"} className={`card block p-4 ${!n.read_at ? "border-gold/40" : ""}`}>
              <div className="flex items-start justify-between gap-2"><p className="font-semibold">{n.title}</p><span className="shrink-0 text-xs text-mute">{dateTime(n.created_at)}</span></div>
              <p className="mt-1 text-sm text-mute">{n.body}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileSupport() {
  const { session, platform } = useAuth();
  const toast = useToast();
  const [list, setList] = useState<any[] | null>(null);
  const [subject, setSubject] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).then(({ data }) => setList(data ?? []));
  useEffect(() => { load(); }, []);
  const send = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (subject.trim().length < 3 || msg.trim().length < 5) return setErr("Preencha o assunto e a mensagem.");
    setBusy(true);
    const { error } = await supabase.from("support_tickets").insert({ user_id: session!.user.id, subject: subject.trim(), message: msg.trim() });
    setBusy(false);
    if (error) setErr(errorMessage(error)); else { setSubject(""); setMsg(""); toast("Mensagem enviada. Responderemos por aqui.", "ok"); load(); }
  };
  const wa = onlyDigits(platform.support_whatsapp);
  return (
    <div className="mx-auto max-w-lg animate-rise">
      <PageHeader title="Atendimento" back="/perfil" />
      {(wa || platform.support_email) && (
        <div className="card mb-4 space-y-1 p-4 text-sm">
          {wa && <a href={`https://wa.me/${wa.length <= 11 ? "55" + wa : wa}`} target="_blank" rel="noopener" className="block text-gold-light">WhatsApp: {platform.support_whatsapp}</a>}
          {platform.support_email && <p className="text-mute">E-mail: {platform.support_email}</p>}
        </div>
      )}
      <form onSubmit={send} className="card space-y-3 p-5">
        <div><label className="label" htmlFor="ss">Assunto</label><input id="ss" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} /></div>
        <div><label className="label" htmlFor="sm">Mensagem</label><textarea id="sm" className="input min-h-[120px] py-3" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={4000} /></div>
        {err && <ErrorBox message={err} />}
        <button className="btn-gold w-full" disabled={busy}>Enviar</button>
      </form>
      <div className="mt-4 space-y-2">
        {(list ?? []).map((t) => (
          <div key={t.id} className="card p-4">
            <div className="flex items-center justify-between gap-2"><p className="font-semibold">{t.subject}</p><StatusBadge status={t.status} /></div>
            <p className="mt-1 whitespace-pre-line text-sm text-mute">{t.message}</p>
            {t.admin_reply && <div className="mt-3 rounded-2xl border border-gold/30 bg-gold/5 p-3 text-sm"><p className="text-xs text-gold-light">Resposta · {dateTime(t.replied_at)}</p><p className="mt-1 whitespace-pre-line">{t.admin_reply}</p></div>}
          </div>
        ))}
      </div>
    </div>
  );
}
