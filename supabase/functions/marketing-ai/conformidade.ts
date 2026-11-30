// Camada de conformidade: regras determinísticas (sem IA) — o que reprova aqui não pode ser publicado.
import { db, getConfig, historico, num } from "./base.ts";

// Termos que a Portaria SPA/MF 1.231/2024 e as políticas das plataformas não permitem (promessa de ganho, renda, pressão, menores)
export const PROIBIDOS = [
  [/ganh\w*\s+garantid/i, "promessa de ganho garantido"],
  [/lucr\w*\s+garantid|lucro\s+certo/i, "promessa de lucro"],
  [/dinheiro\s+f[aá]cil|grana\s+f[aá]cil/i, "dinheiro fácil"],
  [/renda\s+extra|complement\w*\s+(a\s+)?renda|meio\s+de\s+vida/i, "apostas como fonte de renda"],
  [/enriquec|fique\s+rico|ficar\s+rico|mudar\s+de\s+vida/i, "promessa de enriquecimento"],
  [/sem\s+risco|risco\s+zero|100\s*%\s*(de\s+)?(chance|garantid)/i, "ausência de risco"],
  [/aposta\s+certa|dica\s+certeira|jogo\s+pagando|hor[aá]rio\s+pagante|sinais?\s+(do|de)\s+(jogo|tigrinho)/i, "dica/sinal de ganho"],
  [/recuper\w*\s+(suas\s+)?perdas/i, "incentivo a recuperar perdas"],
  [/empr[eé]stimo|cr[eé]dito\s+pessoal|consignado/i, "crédito/empréstimo"],
  [/crian[cç]a|infantil|menor(es)?\s+de\s+idade|adolescente/i, "referência a menores"],
  [/[uú]ltima\s+chance|s[oó]\s+hoje|corra\s+agora/i, "falsa urgência"],
];
const TEM_18 = /18\s*\+|\+\s*18|maiores\s+de\s+18/i;
const TEM_JR = /jogue\s+com\s+responsabilidade|jogo\s+respons[aá]vel|aposte\s+com\s+responsabilidade/i;

export function textoDoCriativo(c) {
  return [c.titulo, c.texto_principal, c.descricao, c.cta, c.roteiro, c.html ? c.html.replace(/<[^>]+>/g, " ") : "", c.svg ? c.svg.replace(/<[^>]+>/g, " ") : ""].filter(Boolean).join(" \n ");
}

export function checarTexto(texto, categoria) {
  const problemas = PROIBIDOS.filter(([re]) => re.test(texto)).map(([, m]) => m);
  const exigeAvisos = categoria === "apostas_b2c";
  return { problemas, falta18: exigeAvisos && !TEM_18.test(texto), faltaJR: exigeAvisos && !TEM_JR.test(texto) };
}

function dominio(url) { try { return new URL(url).hostname.toLowerCase(); } catch (_) { return null; } }

// Elegibilidade de um canal para o anunciante e a categoria da campanha
export function avaliarCanal(canal, anunciante, categoria) {
  const itens = [];
  if (!canal) return [{ id: "canal", titulo: "Canal definido", status: "falha", detalhe: "Campanha sem canal" }];
  if (categoria !== "apostas_b2c") {
    itens.push({ id: "canal_categoria", titulo: `Canal ${canal.nome}`, status: canal.tipo === "adulto" ? "pendente" : "ok", detalhe: categoria === "b2b_plataforma" ? "Venda B2B da plataforma: confirme se o canal classifica como anúncio relacionado a apostas" : "Campanha institucional" });
    return itens;
  }
  if (canal.aceita_apostas === "nao") itens.push({ id: "canal_aceita", titulo: `${canal.nome} aceita apostas`, status: "falha", detalhe: "Canal não aceita anúncios de apostas" });
  else if (canal.aceita_apostas === "verificar") itens.push({ id: "canal_aceita", titulo: `${canal.nome} aceita apostas`, status: "pendente", detalhe: "Política do canal não verificada pelo sistema: confirme com o canal por escrito antes de contratar" });
  else itens.push({ id: "canal_aceita", titulo: `${canal.nome} aceita apostas`, status: "ok", detalhe: "Aceita com requisitos: " + (canal.requisitos ?? []).join("; ") });
  if (canal.id === "meta") {
    const s = anunciante.autorizacao_meta;
    itens.push({ id: "meta_autorizacao", titulo: "Autorização da Meta para jogos e apostas", status: s === "aprovada" ? "ok" : "falha", detalhe: s === "aprovada" ? "Aprovada" : `Situação: ${s}. Solicite em Business Suite → Autorizações e verificações` });
  }
  if (canal.id === "google") {
    const s = anunciante.certificacao_google;
    itens.push({ id: "google_certificacao", titulo: "Certificação de jogos de azar do Google (Brasil)", status: s === "aprovada" ? "ok" : "falha", detalhe: s === "aprovada" ? "Aprovada" : `Situação: ${s}. Solicite pelo formulário de certificação do Google Ads` });
  }
  return itens;
}

export async function verificarCampanha(campanhaId, ator = "sistema") {
  const { data: c, error } = await db.from("mkt_campanhas").select("*").eq("id", campanhaId).single();
  if (error || !c) throw new Error("Campanha não encontrada");
  const [{ data: an }, { data: canal }, { data: criativos }] = await Promise.all([
    db.from("mkt_anunciante").select("*").eq("id", 1).single(),
    c.canal_id ? db.from("mkt_canais").select("*").eq("id", c.canal_id).single() : Promise.resolve({ data: null }),
    db.from("mkt_criativos").select("*").eq("campanha_id", c.id).neq("status", "arquivado"),
  ]);
  const maxDia = num(await getConfig("mkt_orcamento_diario_max", 0)), maxTotal = num(await getConfig("mkt_orcamento_total_max", 0));
  const itens = [];
  const add = (id, titulo, ok, detalhe, pendente = false) => itens.push({ id, titulo, status: ok ? "ok" : pendente ? "pendente" : "falha", detalhe });
  const hoje = new Date().toISOString().slice(0, 10);
  const pub = c.publico ?? {};

  // Público
  add("idade", "Público somente maiores de idade", num(pub.idade_min) >= Math.max(18, an.idade_minima), `Idade mínima da campanha: ${pub.idade_min ?? "não definida"}`);
  const geos = pub.geos ?? [];
  const foraGeo = geos.filter((g) => !(an.geos_permitidos ?? []).includes(g));
  add("geo", "Regiões permitidas", geos.length > 0 && !foraGeo.length, geos.length ? (foraGeo.length ? `Fora do permitido: ${foraGeo.join(", ")}` : `Regiões: ${geos.join(", ")}`) : "Nenhuma região definida");

  // Licença (apostas para o consumidor) e destino WhatsApp
  if (c.categoria === "apostas_b2c") {
    const licOk = !!an.licenca_spa_numero && !!an.licenca_spa_validade && an.licenca_spa_validade >= hoje;
    add("licenca", "Autorização SPA/Ministério da Fazenda válida", licOk, an.licenca_spa_numero ? `Nº ${an.licenca_spa_numero}, validade ${an.licenca_spa_validade ?? "não informada"}` : "Licença não cadastrada no perfil do anunciante (Meta e Google exigem prova de licença para anúncios de apostas)");
    if (licOk && c.fim) add("licenca_periodo", "Licença válida durante toda a campanha", c.fim <= an.licenca_spa_validade, `Campanha termina em ${c.fim}; licença vale até ${an.licenca_spa_validade}`);
  }
  if (c.canal_id === "google") {
    const d = dominio(c.landing_url);
    if (c.categoria === "apostas_b2c") add("dominio", "Site de destino em domínio autorizado (.bet.br)", !!d && d.endsWith(".bet.br"), d ? `Domínio: ${d}` : "O Google exige site de destino");
    else add("destino", "Site de destino definido", !!d, d ?? "O Google exige site de destino");
    const nBusca = (await db.from("mkt_criativos").select("id", { count: "exact", head: true }).eq("campanha_id", c.id).eq("formato", "search").neq("status", "arquivado")).count ?? 0;
    add("google_descricoes", "Pelo menos 2 anúncios de pesquisa (2 descrições)", nBusca >= 2, `${nBusca} criativo(s) de pesquisa`);
    add("palavras_chave", "Palavras-chave definidas", (pub.palavras_chave ?? []).length > 0, `${(pub.palavras_chave ?? []).length} palavra(s)-chave`, true);
  }
  const zap = String(await getConfig("mkt_whatsapp_numero", "") ?? "").replace(/\D/g, "");
  add("whatsapp", "WhatsApp da empresa definido como destino", zap.length >= 12, zap ? `+${zap}` : "Cadastre o número do WhatsApp da empresa em Conformidade");
  add("mensagem_inicial", "Mensagem pronta para o cliente iniciar a conversa", !!(c.rastreamento?.mensagem_inicial || (await getConfig("mkt_mensagem_inicial", ""))), c.rastreamento?.mensagem_inicial ?? "Usando a mensagem padrão", true);

  // Canal
  itens.push(...avaliarCanal(canal, an, c.categoria));

  // Orçamento e período
  add("orcamento_definido", "Orçamento definido", num(c.orcamento_diario) > 0 || num(c.orcamento_total) > 0, `Diário R$ ${c.orcamento_diario ?? "-"} · Total R$ ${c.orcamento_total ?? "-"}`);
  if (c.canal_id === "google") add("orcamento_diario_google", "Orçamento diário definido (Google)", num(c.orcamento_diario) > 0, "O Google trabalha com orçamento diário");
  if (num(c.orcamento_diario) > 0) add("limite_diario", "Dentro do limite diário configurado", num(c.orcamento_diario) <= maxDia, `R$ ${c.orcamento_diario} de no máximo R$ ${maxDia}`);
  if (num(c.orcamento_total) > 0) add("limite_total", "Dentro do limite total configurado", num(c.orcamento_total) <= maxTotal, `R$ ${c.orcamento_total} de no máximo R$ ${maxTotal}`);
  add("periodo", "Período válido", !!c.inicio && !!c.fim && c.fim >= c.inicio && c.fim >= hoje, `${c.inicio ?? "?"} a ${c.fim ?? "?"}`);

  // Criativos
  const ativos = criativos ?? [];
  add("criativos", "Possui criativos", ativos.length > 0, `${ativos.length} criativo(s)`);
  for (const cr of ativos) {
    const t = checarTexto(textoDoCriativo(cr), c.categoria);
    const prob = [...t.problemas];
    if (t.falta18 && cr.formato !== "search") prob.push("falta aviso 18+");
    if (t.faltaJR && cr.formato !== "search") prob.push("falta aviso de jogo responsável");
    if (canal?.formatos?.length && !canal.formatos.includes(cr.formato)) prob.push(`formato ${cr.formato} não é usado em ${canal.nome}`);
    if (cr.formato === "search" && (String(cr.titulo ?? "").length > 30 || String(cr.descricao ?? "").length > 90)) prob.push("título acima de 30 ou descrição acima de 90 caracteres");
    const conf = { ok: !prob.length, problemas: prob, verificado_em: new Date().toISOString() };
    await db.from("mkt_criativos").update({ conformidade: conf }).eq("id", cr.id);
    add(`criativo_${cr.id}`, `Criativo ${cr.formato} ${cr.variante}${cr.titulo ? ` – ${cr.titulo}` : ""}`, !prob.length, prob.length ? prob.join("; ") : "Sem termos proibidos e com avisos obrigatórios");
  }

  const falhas = itens.filter((i) => i.status === "falha").length, pendentes = itens.filter((i) => i.status === "pendente").length;
  const resultado = { aprovado: falhas === 0, falhas, pendentes, itens, verificado_em: new Date().toISOString() };
  const novoStatus = falhas === 0 ? "aguardando_aprovacao" : "reprovada_conformidade";
  if (!["ativa", "pausada", "publicando", "encerrada"].includes(c.status)) {
    await db.from("mkt_campanhas").update({ conformidade: resultado, conformidade_em: resultado.verificado_em, status: novoStatus }).eq("id", c.id);
  } else {
    await db.from("mkt_campanhas").update({ conformidade: resultado, conformidade_em: resultado.verificado_em }).eq("id", c.id);
  }
  await historico(c.id, ator, "verificar_conformidade", { falhas, pendentes, status: novoStatus });
  return { ...resultado, status: novoStatus };
}
