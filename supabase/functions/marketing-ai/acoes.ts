// Ações sensíveis compartilhadas pelo painel e pelo assistente. Todas exigem gerente logado COM o código do autenticador.
import { ErroHttp, db, exigirCodigo, getConfig, historico, logErro } from "./base.ts";
import { verificarCampanha } from "./conformidade.ts";
import { alterarStatusExterno, publicarGoogle, publicarMeta } from "./conectores.ts";

export async function aprovarCampanha(id, m, confirmoPendencias) {
  exigirCodigo(m);
  const conf = await verificarCampanha(id, `${m.nome} (pré-aprovação)`);
  if (!conf.aprovado) throw new ErroHttp("A conformidade tem falhas", 409, { conformidade: conf });
  if (conf.pendentes && !confirmoPendencias) throw new ErroHttp("Há itens pendentes de verificação manual; confirme que verificou", 409, { conformidade: conf });
  await db.from("mkt_campanhas").update({ status: "aprovada", aprovado_por: m.id, aprovado_em: new Date().toISOString() }).eq("id", id);
  await db.from("mkt_criativos").update({ status: "aprovado" }).eq("campanha_id", id).eq("status", "rascunho").eq("conformidade->>ok", "true");
  await historico(id, m.nome ?? m.email, "aprovar", { pendencias_confirmadas: conf.pendentes });
  return { ok: true };
}

export async function publicarCampanha(id, m) {
  exigirCodigo(m);
  const { data: c } = await db.from("mkt_campanhas").select("*").eq("id", id).single();
  if (!c) throw new ErroHttp("Campanha não encontrada", 404);
  if (c.status !== "aprovada") throw new ErroHttp(`Só campanhas aprovadas podem ser publicadas (status atual: ${c.status})`, 409);
  if (!["meta", "google"].includes(c.canal_id)) throw new ErroHttp("Canal sem integração", 409);
  const chave = `publicar:${c.id}:${c.aprovado_em}`;
  const { error: dup } = await db.from("mkt_acoes").insert({ chave, campanha_id: c.id, tipo: "publicar", solicitado_por: m.id, status: "executando" });
  if (dup) throw new ErroHttp("Esta publicação já foi solicitada (proteção contra duplicidade)", 409);
  try {
    const { data: con } = await db.from("mkt_conexoes").select("status").eq("canal_id", c.canal_id).single();
    if (con?.status !== "conectado") throw new Error(`${c.canal_id === "meta" ? "Meta" : "Google Ads"} não está conectado (status: ${con?.status ?? "desconhecido"}). Conecte na Central de Conexões.`);
    const pausado = await getConfig("mkt_publicar_pausado", true);
    const { data: crs } = await db.from("mkt_criativos").select("*").eq("campanha_id", c.id).eq("status", "aprovado");
    await db.from("mkt_campanhas").update({ status: "publicando" }).eq("id", c.id);
    const r = c.canal_id === "meta" ? await publicarMeta(c, crs ?? [], pausado) : await publicarGoogle(c, crs ?? [], pausado);
    await db.from("mkt_campanhas").update({ status: pausado ? "pausada" : "ativa", externo_id: r.externo_id }).eq("id", c.id);
    await db.from("mkt_acoes").update({ status: "ok", resultado: r, concluido_em: new Date().toISOString() }).eq("chave", chave);
    await historico(c.id, m.nome, "publicar", r);
    return { ok: true, publicado_pausado: pausado, ...r };
  } catch (e) {
    await db.from("mkt_acoes").delete().eq("chave", chave);
    await db.from("mkt_campanhas").update({ status: "aprovada" }).eq("id", c.id);
    await logErro("publicar", e, { campanha: c.id });
    throw new ErroHttp(e.message, 502);
  }
}

export async function statusCampanha(id, m, ativar) {
  exigirCodigo(m);
  const { data: c } = await db.from("mkt_campanhas").select("*").eq("id", id).single();
  if (!c || !["ativa", "pausada"].includes(c.status) || !c.externo_id) throw new ErroHttp("Campanha não está publicada", 409);
  if (ativar && (await getConfig("mkt_exige_aprovacao_humana", true)) && !c.aprovado_por) throw new ErroHttp("Campanha sem aprovação", 409);
  await alterarStatusExterno(c, !!ativar);
  await db.from("mkt_campanhas").update({ status: ativar ? "ativa" : "pausada" }).eq("id", c.id);
  await historico(c.id, m.nome, ativar ? "ativar" : "pausar", null);
  return { ok: true };
}
