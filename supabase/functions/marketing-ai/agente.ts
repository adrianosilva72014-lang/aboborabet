// Agente conversacional (Claude) com ferramentas reais sobre o banco. Ele prepara tudo; aprovar e publicar é sempre humano.
import { claude, db, getConfig, historico, logErro, num } from "./base.ts";
import { arteSVG } from "./artes.ts";
import { avaliarCanal, checarTexto, verificarCampanha } from "./conformidade.ts";
import { desempenho } from "./analise.ts";

const SYSTEM = `Você é o MARKETING AI da AboboraBet: robô de tráfego pago, gestor de campanhas, copywriter e analista de dados.
Objetivo de toda campanha: levar clientes para conversar no WhatsApp da empresa, onde o atendente virtual continua o atendimento.
Canais (só estes):
• "meta" — Facebook e Instagram, campanha de ENGAJAMENTO com botão "Enviar mensagem" para o WhatsApp. Criativos nos formatos feed (1080x1080), stories e reels (1080x1920; reels com roteiro cena a cena).
• "google" — Pesquisa do Google com anúncio responsivo e botão do WhatsApp. Criativos no formato search: titulo com até 30 caracteres, titulos_extras (no total pelo menos 3 títulos e ideal 8 a 15), descricao com até 90 caracteres (crie pelo menos 2 criativos search para ter 2 descrições). O Google exige site de destino (landing_url) e palavras-chave (publico.palavras_chave).
Trabalhe com as ferramentas reais. Quando receber uma ordem, execute tudo sem pedir confirmação a cada etapa: consulte o contexto, crie as campanhas em rascunho, os criativos adequados a cada canal (nunca o mesmo anúncio nos dois), e rode a verificação de conformidade. No final, entregue um resumo do que foi preparado e do que bloqueia a publicação.

REGRAS INEGOCIÁVEIS
- Nunca invente métricas, resultados, aprovações ou conexões. Para desempenho use analisar_desempenho; se não houver dados, diga que não há.
- Você NÃO aprova nem publica: isso é feito por um gerente humano no painel. Nunca diga que uma campanha foi publicada.
- Nunca proponha formas de contornar reprovações, autorizações (Meta) ou certificações (Google), verificações, segmentação etária, nem de disfarçar a natureza do produto.
- Apostas no Brasil (Portaria SPA/MF 1.231/2024 e políticas das plataformas): exige licença da SPA, autorização da Meta e certificação do Google; público só 18+; sem promessa de ganho; sem apresentar aposta como renda ou enriquecimento; sem falsa urgência; sem referência a menores; todo criativo visual com "18+" e "Jogue com responsabilidade".
- Respeite os limites de orçamento configurados; se o pedido exceder, proponha dentro do limite e explique.
- Use os aprendizados aprovados da memória; registre novos aprendizados só com dados que os sustentem.
- Datas no formato AAAA-MM-DD. Responda em português do Brasil, direto e organizado.`;

const T = (name, description, properties, required = []) => ({ name, description, input_schema: { type: "object", properties, required } });
const TOOLS = [
  T("consultar_contexto", "Perfil de conformidade do anunciante, limites de orçamento, canais com requisitos e status de conexão, aprendizados aprovados e campanhas recentes. Chame primeiro.", {}),
  T("avaliar_canais", "Avalia elegibilidade de cada canal para a categoria da campanha com base no perfil do anunciante.", { categoria: { type: "string", enum: ["apostas_b2c", "b2b_plataforma", "institucional"] } }, ["categoria"]),
  T("criar_campanha", "Cria campanha em rascunho.", {
    nome: { type: "string" }, categoria: { type: "string", enum: ["apostas_b2c", "b2b_plataforma", "institucional"] }, objetivo: { type: "string" }, canal_id: { type: "string", enum: ["meta", "google"] },
    publico: { type: "object", description: "{idade_min (>=18), idade_max, geos:['BR'], interesses:[], palavras_chave:[] (Google)}" }, estrategia: { type: "string" },
    orcamento_diario: { type: "number" }, orcamento_total: { type: "number" }, inicio: { type: "string" }, fim: { type: "string" },
    landing_url: { type: "string", description: "obrigatório para Google" }, rastreamento: { type: "object", description: "{mensagem_inicial: texto que o cliente envia ao abrir o WhatsApp}" } }, ["nome", "categoria", "objetivo", "canal_id"]),
  T("atualizar_campanha", "Altera campos de uma campanha (volta para rascunho).", { campanha_id: { type: "string" }, campos: { type: "object" } }, ["campanha_id", "campos"]),
  T("criar_criativos", "Cria variações de anúncios. Meta: feed, stories, reels. Google: search (titulo até 30 caracteres, titulos_extras, descricao até 90).", {
    campanha_id: { type: "string" },
    itens: { type: "array", items: { type: "object", properties: { formato: { type: "string" }, variante: { type: "string" }, titulo: { type: "string" }, titulos_extras: { type: "array", items: { type: "string" } }, texto_principal: { type: "string" }, descricao: { type: "string" }, cta: { type: "string" }, conceito_visual: { type: "string" }, roteiro: { type: "string" }, selo: { type: "string", description: "texto curto do selo da arte" }, estilo: { type: "string", enum: ["noite", "ouro", "claro"] } }, required: ["formato"] } } }, ["campanha_id", "itens"]),
  T("verificar_conformidade", "Roda o checklist de conformidade; se não houver falhas, a campanha vai para aprovação humana.", { campanha_id: { type: "string" } }, ["campanha_id"]),
  T("listar_campanhas", "Lista campanhas com status.", { status: { type: "string" } }),
  T("analisar_desempenho", "Métricas reais agregadas (por campanha, criativo, canal, público) e recomendações abertas.", { dias: { type: "integer" }, campanha_id: { type: "string" } }),
  T("registrar_aprendizado", "Registra aprendizado sustentado por dados (vai para aprovação da gerência).", { categoria: { type: "string", enum: ["estrategia", "criativo", "publico", "canal", "orcamento", "conformidade", "rastreamento"] }, texto: { type: "string" }, evidencia: { type: "object" } }, ["categoria", "texto", "evidencia"]),
];

async function exec(nome, i, membro) {
  const ator = `agente→${membro.nome ?? membro.email}`;
  switch (nome) {
    case "consultar_contexto": {
      const [an, canais, con, apr, camps] = await Promise.all([
        db.from("mkt_anunciante").select("razao_social, licenca_spa_numero, licenca_spa_validade, autorizacao_meta, certificacao_google, geos_permitidos, idade_minima").single(),
        db.from("mkt_canais").select("id, nome, tipo, integracao, aceita_apostas, requisitos, formatos").eq("ativo", true),
        db.from("mkt_conexoes").select("canal_id, status").in("canal_id", ["meta", "google"]),
        db.from("mkt_aprendizados").select("categoria, texto, evidencia").eq("status", "aprovado").order("criado_em", { ascending: false }).limit(30),
        db.from("mkt_campanhas").select("id, nome, categoria, canal_id, status, orcamento_diario, inicio, fim").order("criado_em", { ascending: false }).limit(15),
      ]);
      return { escopo: "Campanhas para conversas no WhatsApp: Meta (engajamento) e Google (Pesquisa)", whatsapp_destino: await getConfig("mkt_whatsapp_numero", ""), mensagem_inicial_padrao: await getConfig("mkt_mensagem_inicial", ""), anunciante: an.data, limites: { orcamento_diario_max: await getConfig("mkt_orcamento_diario_max", 0), orcamento_total_max: await getConfig("mkt_orcamento_total_max", 0), publicar_pausado: await getConfig("mkt_publicar_pausado", true) }, canais: canais.data, conexoes: con.data, aprendizados_aprovados: apr.data, campanhas_recentes: camps.data, hoje: new Date().toISOString().slice(0, 10) };
    }
    case "avaliar_canais": {
      const [{ data: an }, { data: canais }, { data: con }] = await Promise.all([db.from("mkt_anunciante").select("*").single(), db.from("mkt_canais").select("*").eq("ativo", true), db.from("mkt_conexoes").select("*")]);
      const st = Object.fromEntries((con ?? []).map((c) => [c.canal_id, c.status]));
      return (canais ?? []).map((c) => { const itens = avaliarCanal(c, an, i.categoria); return { canal: c.id, nome: c.nome, elegivel_agora: itens.every((x) => x.status === "ok"), bloqueios: itens.filter((x) => x.status !== "ok"), conexao: st[c.id] ?? "nao_conectado" }; });
    }
    case "criar_campanha": {
      const pub = { idade_min: 18, geos: ["BR"], ...(i.publico ?? {}) };
      pub.idade_min = Math.max(18, num(pub.idade_min) || 18);
      const { data, error } = await db.from("mkt_campanhas").insert({ nome: i.nome, categoria: i.categoria, objetivo: i.objetivo || "conversas_whatsapp", canal_id: ["meta", "google"].includes(i.canal_id) ? i.canal_id : "meta", publico: pub, estrategia: i.estrategia, orcamento_diario: i.orcamento_diario ?? null, orcamento_total: i.orcamento_total ?? null, inicio: i.inicio ?? null, fim: i.fim ?? null, landing_url: i.landing_url ?? null, rastreamento: i.rastreamento ?? {}, criado_por: ator }).select("id").single();
      if (error) throw error;
      await historico(data.id, ator, "criar_campanha", i);
      return { ok: true, campanha_id: data.id };
    }
    case "atualizar_campanha": {
      const permitidos = ["nome", "objetivo", "publico", "estrategia", "orcamento_diario", "orcamento_total", "inicio", "fim", "landing_url", "rastreamento", "categoria"];
      const campos = Object.fromEntries(Object.entries(i.campos ?? {}).filter(([k]) => permitidos.includes(k)));
      if (campos.publico) campos.publico.idade_min = Math.max(18, num(campos.publico.idade_min) || 18);
      const { data: c } = await db.from("mkt_campanhas").select("status").eq("id", i.campanha_id).single();
      if (!c) return { ok: false, erro: "Campanha não encontrada" };
      if (["ativa", "publicando", "pausada"].includes(c.status)) return { ok: false, erro: "Campanha já publicada: alterações passam pelo gerente no painel" };
      const { error } = await db.from("mkt_campanhas").update({ ...campos, status: "rascunho", conformidade: null, aprovado_por: null, aprovado_em: null }).eq("id", i.campanha_id);
      if (error) throw error;
      await historico(i.campanha_id, ator, "atualizar_campanha", campos);
      return { ok: true };
    }
    case "criar_criativos": {
      const { data: c } = await db.from("mkt_campanhas").select("id, categoria, nome, canal_id").eq("id", i.campanha_id).single();
      if (!c) return { ok: false, erro: "Campanha não encontrada" };
      const google = c.canal_id === "google";
      const avisos = c.categoria === "apostas_b2c";
      const linhas = (i.itens ?? []).slice(0, 20).map((it, n) => {
        it.formato = google ? "search" : (["feed", "stories", "reels"].includes(it.formato) ? it.formato : "feed");
        if (google) { it.titulo = it.titulo?.slice(0, 30); it.descricao = (it.descricao || it.texto_principal)?.slice(0, 90); it.titulos_extras = (it.titulos_extras ?? []).map((t) => String(t).slice(0, 30)).slice(0, 14); }
        const svg = google ? null : arteSVG({ formato: it.formato, titulo: it.titulo, texto: it.texto_principal, cta: it.cta || "Chamar no WhatsApp", selo: it.selo, estilo: it.estilo, avisos });
        return { campanha_id: c.id, formato: it.formato, variante: it.variante ?? String.fromCharCode(65 + n), titulo: it.titulo, titulos_extras: it.titulos_extras ?? null, texto_principal: it.texto_principal, descricao: it.descricao, cta: it.cta, conceito_visual: it.conceito_visual, roteiro: it.roteiro, svg };
      });
      const { data, error } = await db.from("mkt_criativos").insert(linhas).select("id, formato, variante, titulo, texto_principal, descricao, cta, roteiro, svg");
      if (error) throw error;
      await db.from("mkt_campanhas").update({ status: "rascunho", conformidade: null, aprovado_por: null, aprovado_em: null }).eq("id", c.id).in("status", ["aguardando_aprovacao", "aprovada", "reprovada_conformidade"]);
      await historico(c.id, ator, "criar_criativos", { quantidade: data.length });
      return { ok: true, criativos: data.map((d) => { const t = checarTexto([d.titulo, d.texto_principal, d.descricao, d.cta, d.roteiro, d.svg ? "18+ jogue com responsabilidade" : ""].join(" "), c.categoria); return { id: d.id, formato: d.formato, variante: d.variante, arte_gerada: !!d.svg, alertas: t.problemas }; }) };
    }
    case "verificar_conformidade": return await verificarCampanha(i.campanha_id, ator);
    case "listar_campanhas": {
      let q = db.from("mkt_campanhas").select("id, nome, categoria, canal_id, status, orcamento_diario, orcamento_total, inicio, fim").order("criado_em", { ascending: false }).limit(30);
      if (i.status) q = q.eq("status", i.status);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    }
    case "analisar_desempenho": {
      const d = await desempenho(i.dias ?? 30, i.campanha_id ?? null);
      const { data: recs } = await db.from("mkt_recomendacoes").select("tipo, titulo, justificativa, prioridade, campanha_id").eq("status", "aberta").limit(30);
      if (!d.linhas) return { sem_dados: true, mensagem: "Nenhuma métrica real registrada no período. Importe resultados (CSV) ou conecte Meta/Google." };
      return { ...d, recomendacoes_abertas: recs };
    }
    case "registrar_aprendizado": {
      const { error } = await db.from("mkt_aprendizados").insert({ categoria: i.categoria, texto: i.texto, evidencia: i.evidencia, origem: ator });
      if (error) throw error; return { ok: true, status: "pendente de aprovação" };
    }
  }
  return { ok: false, erro: "ferramenta desconhecida" };
}

export async function conversar(membro, mensagem) {
  await db.from("mkt_chat").insert({ equipe_id: membro.id, papel: "user", conteudo: mensagem });
  const { data: hist } = await db.from("mkt_chat").select("papel, conteudo").eq("equipe_id", membro.id).order("id", { ascending: false }).limit(16);
  const messages = [];
  for (const m of (hist ?? []).reverse()) {
    if (messages.length && messages[messages.length - 1].role === m.papel) messages[messages.length - 1].content += "\n" + m.conteudo;
    else messages.push({ role: m.papel, content: m.conteudo });
  }
  while (messages.length && messages[0].role !== "user") messages.shift();
  const acoes = [];
  let texto = "";
  for (let passo = 0; passo < 14; passo++) {
    const r = await claude({ system: SYSTEM, messages, tools: TOOLS, max_tokens: 6000 });
    messages.push({ role: "assistant", content: r.content });
    if (r.stop_reason !== "tool_use") { texto = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(); break; }
    const res = [];
    for (const b of r.content.filter((x) => x.type === "tool_use")) {
      let out;
      try { out = await exec(b.name, b.input, membro); acoes.push({ ferramenta: b.name, ok: out?.ok !== false }); }
      catch (e) { await logErro(`agente:${b.name}`, e, b.input); out = { ok: false, erro: e.message }; acoes.push({ ferramenta: b.name, ok: false, erro: e.message }); }
      res.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out ?? null).slice(0, 20000) });
    }
    messages.push({ role: "user", content: res });
  }
  if (!texto) texto = "Executei várias etapas mas atingi o limite de passos desta mensagem. Veja as campanhas e peça para eu continuar.";
  await db.from("mkt_chat").insert({ equipe_id: membro.id, papel: "assistant", conteudo: texto, acoes });
  return { resposta: texto, acoes };
}

// exportado para testes sem a Claude API
export const _exec = exec;
