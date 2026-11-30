import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { fetchAll, supabase, type Campaign, type Order, type Profile } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import { CONFIG } from "../../config";
import { brl, dateShort, dateTime, digitsFor, downloadText, onlyDigits, pad, slugify, toCSV, uid } from "../../lib/format";
import { errorMessage } from "../../lib/errors";
import { Empty, ErrorBox, Icon, PageHeader, PageLoader, StatusBadge, useToast } from "../../components/ui";

export function CampaignList() {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [f, setF] = useState("");
  useEffect(() => { supabase.from("campaigns").select("*").order("created_at", { ascending: false }).then(({ data }) => setList((data ?? []) as Campaign[])); }, []);
  if (!list) return <PageLoader />;
  const shown = list.filter((c) => !f || c.status === f);
  return (
    <div>
      <PageHeader title="Campanhas" right={<Link to="/admin/campanhas/nova" className="btn-gold btn-sm"><Icon name="plus" className="h-4 w-4" /> Nova</Link>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {[["", "Todas"], ["draft", "Rascunhos"], ["published", "Publicadas"], ["closed", "Encerradas"], ["drawn", "Sorteadas"], ["archived", "Arquivadas"]].map(([k, l]) => (
          <button key={k} onClick={() => setF(k)} className={`chip ${f === k ? "chip-on" : ""}`}>{l}</button>
        ))}
      </div>
      {!shown.length ? <Empty title="Nenhuma campanha" action={<Link to="/admin/campanhas/nova" className="btn-gold">Criar campanha</Link>} /> : (
        <div className="card divide-y divide-white/[0.07]">
          {shown.map((c) => (
            <Link key={c.id} to={`/admin/campanhas/${c.id}`} className="flex items-center gap-3 p-4 hover:bg-white/[0.06]">
              {c.images[0] ? <img src={c.images[0]} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <div className="h-12 w-12 rounded-lg bg-white/[0.06]" />}
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{c.title}</p><p className="text-xs text-mute">{brl(c.price_cents)} · {c.sold_count}/{c.total_numbers} vendidos · sorteio {dateShort(c.draw_date)}</p></div>
              <StatusBadge status={c.status} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const empty = {
  title: "", slug: "", prize: "", category: "Geral", description: "", regulation: "", images: [] as string[],
  price: "10,00", total_numbers: "100", max_per_order: "200", min_age: "18", draw_date: "",
  organizer_name: "", organizer_document: "", organizer_contact: "", authorization_type: "", authorization_number: "",
  featured: false, compliance: false,
};

function regulationTemplate(v: typeof empty) {
  const k = digitsFor(Number(v.total_numbers) || 100);
  return `REGULAMENTO — ${v.title || "[título]"}

1. ORGANIZADOR: ${v.organizer_name || "[nome]"}, inscrito no CPF/CNPJ ${v.organizer_document || "[documento]"}. Contato: ${v.organizer_contact || "[contato]"}.
2. AUTORIZAÇÃO: ${v.authorization_type || "[órgão/tipo]"} nº ${v.authorization_number || "[número]"}.
3. PRÊMIO: ${v.prize || "[descrição completa do prêmio]"}.
4. PARTICIPAÇÃO: pessoas físicas maiores de ${v.min_age} anos, com CPF válido, cadastradas na plataforma. Cada número custa R$ ${v.price}. Serão emitidos ${v.total_numbers} números, de ${"0".repeat(k)} a ${String((Number(v.total_numbers) || 100) - 1)}.
5. PAGAMENTO: exclusivamente por Pix. A participação só é válida após a confirmação do pagamento. Reservas não pagas em 30 minutos são canceladas automaticamente.
6. APURAÇÃO: pelo resultado da extração da Loteria Federal (Caixa) de ${v.draw_date ? new Date(v.draw_date).toLocaleDateString("pt-BR") : "[data]"}. O número vencedor é formado pelos últimos ${k} algarismos do 1º prêmio. Se esse número não tiver sido vendido, vale o 2º prêmio, e assim sucessivamente até o 5º. Se nenhum dos cinco corresponder a um número vendido, ganha o próximo número vendido em ordem crescente a partir do número formado pelo 1º prêmio.
7. ENTREGA: o ganhador será contatado pelos dados do cadastro em até [x] dias e o prêmio entregue em até [x] dias, sem custo ao ganhador, salvo tributos previstos em lei.
8. DIVULGAÇÃO: o resultado é publicado na área Ganhadores com o concurso utilizado e o registro da apuração.
9. CASOS OMISSOS: serão resolvidos pelo organizador conforme a legislação vigente.`;
}

export function CampaignEditor() {
  const { id } = useParams();
  const isNew = !id || id === "nova";
  const nav = useNavigate();
  const toast = useToast();
  const { session } = useAuth();
  const [v, setV] = useState({ ...empty });
  const [orig, setOrig] = useState<Campaign | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loaded, setLoaded] = useState(isNew);

  useEffect(() => {
    if (isNew) return;
    supabase.from("campaigns").select("*").eq("id", id!).single().then(({ data, error }) => {
      if (error || !data) { setErr(errorMessage(error)); setLoaded(true); return; }
      const c = data as Campaign;
      setOrig(c);
      const local = c.draw_date ? new Date(new Date(c.draw_date).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
      setV({ title: c.title, slug: c.slug, prize: c.prize, category: c.category, description: c.description, regulation: c.regulation, images: c.images,
        price: (c.price_cents / 100).toFixed(2).replace(".", ","), total_numbers: String(c.total_numbers), max_per_order: String(c.max_per_order), min_age: String(c.min_age),
        draw_date: local, organizer_name: c.organizer_name, organizer_document: c.organizer_document, organizer_contact: c.organizer_contact,
        authorization_type: c.authorization_type, authorization_number: c.authorization_number, featured: c.featured, compliance: !!c.compliance_confirmed_at });
      setLoaded(true);
    });
  }, [id]);

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const val = e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value;
    setV((x) => ({ ...x, [k]: val }));
  };
  const locked = !!orig && (orig.sold_count > 0 || orig.reserved_count > 0);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true); setErr("");
    const urls: string[] = [];
    for (const f of Array.from(files)) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setErr("Use JPG, PNG ou WEBP."); continue; }
      if (f.size > 5 * 1024 * 1024) { setErr("Cada imagem pode ter até 5 MB."); continue; }
      const path = `${slugify(v.title || "campanha")}/${uid()}.${f.type.split("/")[1]}`;
      const { error } = await supabase.storage.from("campaign-images").upload(path, f, { cacheControl: "31536000", upsert: false });
      if (error) { setErr(errorMessage(error)); continue; }
      urls.push(supabase.storage.from("campaign-images").getPublicUrl(path).data.publicUrl);
    }
    setV((x) => ({ ...x, images: [...x.images, ...urls] }));
    setUploading(false);
  };

  const payload = () => ({
    title: v.title.trim(), slug: (v.slug || slugify(v.title)).trim(), prize: v.prize.trim(), category: v.category, description: v.description, regulation: v.regulation,
    images: v.images, price_cents: Math.round(parseFloat(v.price.replace(/\./g, "").replace(",", ".")) * 100), total_numbers: parseInt(v.total_numbers, 10),
    max_per_order: parseInt(v.max_per_order, 10), min_age: Math.max(18, parseInt(v.min_age, 10) || 18), draw_date: v.draw_date ? new Date(v.draw_date).toISOString() : null,
    organizer_name: v.organizer_name.trim(), organizer_document: onlyDigits(v.organizer_document), organizer_contact: v.organizer_contact.trim(),
    authorization_type: v.authorization_type.trim(), authorization_number: v.authorization_number.trim(), featured: v.featured,
    compliance_confirmed_at: v.compliance ? (orig?.compliance_confirmed_at ?? new Date().toISOString()) : null,
    compliance_confirmed_by: v.compliance ? (orig as any)?.compliance_confirmed_by ?? session?.user.id : null,
  });

  const save = async (status?: Campaign["status"]) => {
    setErr("");
    const p: any = payload();
    if (!p.title || !p.prize) return setErr("Preencha título e prêmio.");
    if (!(p.price_cents > 0)) return setErr("Valor por número inválido.");
    if (!(p.total_numbers >= 10 && p.total_numbers <= 100000)) return setErr("Quantidade entre 10 e 100.000 números.");
    if (status) p.status = status;
    setBusy(true);
    const r = isNew ? await supabase.from("campaigns").insert({ ...p, created_by: session?.user.id }).select().single()
                    : await supabase.from("campaigns").update(p).eq("id", id!).select().single();
    setBusy(false);
    if (r.error) return setErr(errorMessage(r.error));
    toast(status === "published" ? "Campanha publicada." : "Campanha salva.", "ok");
    if (isNew) nav(`/admin/campanhas/${(r.data as Campaign).id}`, { replace: true });
    else setOrig(r.data as Campaign);
  };

  const remove = async () => {
    if (!orig || orig.status !== "draft") return;
    const { error } = await supabase.from("campaigns").delete().eq("id", orig.id);
    if (error) return setErr(errorMessage(error));
    nav("/admin/campanhas");
  };

  if (!loaded) return <PageLoader />;
  const F = ({ k, label, ...rest }: { k: keyof typeof empty; label: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
    <div><label className="label" htmlFor={`f-${k}`}>{label}</label><input id={`f-${k}`} className="input" value={v[k] as string} onChange={set(k)} {...rest} /></div>
  );

  return (
    <div className="max-w-3xl">
      <PageHeader title={isNew ? "Nova campanha" : "Editar campanha"} back="/admin/campanhas" right={orig && <StatusBadge status={orig.status} />} />
      {orig && <div className="mb-4 flex flex-wrap gap-2"><Link to={`/admin/campanhas/${orig.id}/participantes`} className="btn-ghost btn-sm">Participações ({orig.sold_count} vendidos)</Link><Link to={`/rifa/${orig.slug}`} className="btn-ghost btn-sm">Ver página</Link></div>}

      <div className="space-y-5">
        <section className="card space-y-4 p-5">
          <p className="font-semibold">Prêmio</p>
          {F({ k: "title", label: "Título da campanha", required: true })}
          <div className="grid gap-4 sm:grid-cols-2">
            {F({ k: "slug", label: "Endereço (slug)", placeholder: slugify(v.title) || "moto-0km" })}
            <div><label className="label" htmlFor="f-cat">Categoria</label><select id="f-cat" className="input" value={v.category} onChange={set("category")}>{CONFIG.categories.map((c) => <option key={c}>{c}</option>)}</select></div>
          </div>
          {F({ k: "prize", label: "Nome do prêmio" })}
          <div><label className="label" htmlFor="f-desc">Descrição completa</label><textarea id="f-desc" className="input min-h-[120px] py-3" value={v.description} onChange={set("description")} /></div>
          <div>
            <p className="label">Fotografias</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {v.images.map((src, i) => (
                <div key={src} className="relative aspect-square overflow-hidden rounded-2xl border border-white/10">
                  <img src={src} alt="" className="h-full w-full object-cover" />
                  <div className="absolute inset-x-1 bottom-1 flex justify-between">
                    <button type="button" className="rounded bg-ink/80 px-1.5 text-xs" disabled={i === 0} onClick={() => setV((x) => { const a = [...x.images]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return { ...x, images: a }; })} aria-label="Mover para a esquerda">←</button>
                    <button type="button" className="rounded bg-bad/80 px-1.5 text-xs" onClick={() => setV((x) => ({ ...x, images: x.images.filter((_, j) => j !== i) }))} aria-label="Remover foto">✕</button>
                  </div>
                  {i === 0 && <span className="absolute left-1 top-1 rounded bg-gold px-1 text-[10px] font-bold text-ink">Capa</span>}
                </div>
              ))}
              <label className="grid aspect-square cursor-pointer place-items-center rounded-2xl border border-dashed border-gold/40 text-center text-xs text-mute">
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
                {uploading ? "Enviando…" : <span><Icon name="upload" className="mx-auto mb-1 h-5 w-5 text-gold" />Adicionar</span>}
              </label>
            </div>
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <p className="font-semibold">Números e datas</p>
          {locked && <p className="rounded-2xl bg-white/[0.06] p-3 text-xs text-mute">Há reservas ou vendas: valor, quantidade e modalidade estão travados.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {F({ k: "price", label: "Valor por número (R$)", inputMode: "decimal", disabled: locked })}
            {F({ k: "total_numbers", label: "Quantidade de números", inputMode: "numeric", disabled: locked })}
            {F({ k: "max_per_order", label: "Máximo por compra", inputMode: "numeric" })}
            {F({ k: "min_age", label: "Idade mínima", inputMode: "numeric" })}
          </div>
          <p className="text-xs text-mute">Use 100, 1.000, 10.000 ou 100.000 números para casar com os algarismos da Loteria Federal.</p>
          {F({ k: "draw_date", label: "Data e hora do sorteio (extração da Loteria Federal)", type: "datetime-local" })}
          <p className="text-xs text-mute">As vendas encerram automaticamente nesse horário. Modalidade: Loteria Federal.</p>
        </section>

        <section className="card space-y-4 p-5">
          <p className="font-semibold">Organizador e conformidade legal</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {F({ k: "organizer_name", label: "Nome / razão social" })}
            {F({ k: "organizer_document", label: "CPF ou CNPJ", inputMode: "numeric" })}
          </div>
          {F({ k: "organizer_contact", label: "Contato público (e-mail ou telefone)" })}
          <div className="grid gap-4 sm:grid-cols-2">
            {F({ k: "authorization_type", label: "Autorização (órgão / tipo)", placeholder: "Ex.: Certificado de Autorização SPA/MF" })}
            {F({ k: "authorization_number", label: "Número da autorização" })}
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between"><label className="label !mb-0" htmlFor="f-reg">Regulamento</label><button type="button" className="text-xs text-gold-light underline" onClick={() => setV((x) => ({ ...x, regulation: regulationTemplate(x) }))}>Gerar modelo</button></div>
            <textarea id="f-reg" className="input min-h-[220px] py-3 text-sm" value={v.regulation} onChange={set("regulation")} />
            <p className="mt-1 text-xs text-mute">Mínimo de 200 caracteres. Revise o modelo com seu advogado e complete os campos entre colchetes.</p>
          </div>
          <label className="flex items-start gap-3 rounded-2xl border border-gold/30 p-3 text-sm">
            <input type="checkbox" checked={v.compliance} onChange={set("compliance")} className="mt-0.5 h-5 w-5 accent-[#F7A823]" />
            <span>Confirmo que esta campanha possui a autorização aplicável informada acima, que a modalidade de sorteio é legalmente permitida e que o regulamento foi revisado. Sem esta confirmação a campanha não pode ser publicada.</span>
          </label>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={v.featured} onChange={set("featured")} className="h-5 w-5 accent-[#F7A823]" /> Destacar no banner da página inicial</label>
        </section>

        {err && <ErrorBox message={err} />}
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={busy} onClick={() => save()}>Salvar</button>
          {(isNew || orig?.status === "draft" || orig?.status === "archived") && <button className="btn-gold" disabled={busy} onClick={() => save("published")}>Publicar</button>}
          {orig?.status === "published" && <button className="btn-ghost" disabled={busy} onClick={() => save("closed")}>Encerrar vendas</button>}
          {orig && ["published", "closed", "drawn", "draft"].includes(orig.status) && <button className="btn-ghost" disabled={busy} onClick={() => save("archived")}>Arquivar</button>}
          {orig?.status === "draft" && <button className="btn-ghost text-red-300" disabled={busy} onClick={remove}>Excluir rascunho</button>}
        </div>
      </div>
    </div>
  );
}

export function CampaignParticipants() {
  const { id } = useParams();
  const [c, setC] = useState<Campaign | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [q, setQ] = useState("");
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("campaigns").select("*").eq("id", id!).single();
      setC(data as Campaign);
      const os = await fetchAll<Order>((a, b) => supabase.from("orders").select("*").eq("campaign_id", id!).order("created_at", { ascending: false }).range(a, b));
      const ids = [...new Set(os.map((o) => o.user_id))];
      const m = new Map<string, Profile>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data: ps } = await supabase.from("profiles").select("*").in("id", ids.slice(i, i + 200));
        (ps ?? []).forEach((p: any) => m.set(p.id, p));
      }
      setPeople(m); setOrders(os);
    })();
  }, [id]);
  const shown = useMemo(() => (orders ?? []).filter((o) => {
    if (!q) return true;
    const p = people.get(o.user_id);
    return [p?.full_name, p?.email, p?.cpf, o.code, ...o.numbers.map(String)].some((x) => x?.toLowerCase().includes(q.toLowerCase()));
  }), [orders, q, people]);
  if (!orders || !c) return <PageLoader />;
  const exportCsv = () => downloadText(`participacoes-${c.slug}.csv`, toCSV(orders.filter((o) => o.status === "paid").map((o) => {
    const p = people.get(o.user_id);
    return { pedido: o.code, nome: p?.full_name, cpf: p?.cpf, telefone: p?.phone, email: p?.email, numeros: o.numbers.map((n) => pad(n, c.total_numbers)).join(" "), quantidade: o.quantity, valor: (o.amount_cents / 100).toFixed(2).replace(".", ","), pago_em: dateTime(o.paid_at) };
  })));
  return (
    <div>
      <PageHeader title="Participações" back={`/admin/campanhas/${id}`} right={<button onClick={exportCsv} className="btn-ghost btn-sm"><Icon name="download" className="h-4 w-4" /> CSV</button>} />
      <p className="mb-3 text-sm text-mute">{c.title} · {c.sold_count} vendidos · {c.reserved_count} reservados</p>
      <input className="input mb-4" placeholder="Buscar nome, CPF, e-mail, pedido ou número" value={q} onChange={(e) => setQ(e.target.value)} />
      {!shown.length ? <Empty title="Sem participações" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-mute"><tr><th className="p-3">Participante</th><th className="p-3">Números</th><th className="p-3 text-right">Valor</th><th className="p-3">Status</th></tr></thead>
            <tbody className="divide-y divide-white/[0.07]">
              {shown.map((o) => { const p = people.get(o.user_id); return (
                <tr key={o.id}><td className="p-3"><Link to={`/admin/clientes/${o.user_id}`} className="font-semibold hover:text-gold-light">{p?.full_name ?? "—"}</Link><p className="text-xs text-mute">{o.code} · {dateTime(o.created_at)}</p></td>
                  <td className="max-w-[260px] p-3 font-mono text-xs">{o.numbers.map((n) => pad(n, c.total_numbers)).join(" ")}</td>
                  <td className="whitespace-nowrap p-3 text-right">{brl(o.amount_cents)}</td><td className="p-3"><StatusBadge status={o.status} /></td></tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
