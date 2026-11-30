// Inteligência de desempenho: tudo calculado a partir de mkt_metricas (dados reais importados ou sincronizados).
import { db, div, num, r2 } from "./base.ts";

function agrega(linhas) {
  const a = { impressoes: 0, cliques: 0, gasto: 0, conversoes: 0, receita: 0, freqSoma: 0, freqN: 0, dias: new Set() };
  for (const l of linhas) {
    a.impressoes += num(l.impressoes); a.cliques += num(l.cliques); a.gasto += num(l.gasto);
    a.conversoes += num(l.conversoes); a.receita += num(l.receita); a.dias.add(l.data);
    if (l.frequencia != null) { a.freqSoma += num(l.frequencia); a.freqN++; }
  }
  return {
    impressoes: a.impressoes, cliques: a.cliques, gasto: r2(a.gasto), conversoes: a.conversoes, receita: r2(a.receita), dias: a.dias.size,
    ctr: r2(div(a.cliques * 100, a.impressoes)), cpc: r2(div(a.gasto, a.cliques)), cpm: r2(div(a.gasto * 1000, a.impressoes)),
    cpa: r2(div(a.gasto, a.conversoes)), roas: r2(div(a.receita, a.gasto)), taxa_conversao: r2(div(a.conversoes * 100, a.cliques)),
    frequencia: a.freqN ? r2(a.freqSoma / a.freqN) : null,
  };
}

// teste de duas proporções (CTR A vs B); retorna p-valor bicaudal aproximado
function pValor(c1, n1, c2, n2) {
  if (!n1 || !n2) return 1;
  const p = (c1 + c2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!se) return 1;
  const z = Math.abs(c1 / n1 - c2 / n2) / se;
  if (z === 0) return 1;
  const t = 1 / (1 + 0.2316419 * z), d = 0.3989423 * Math.exp(-z * z / 2);
  const cauda = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return Math.min(1, Math.max(0, 2 * cauda));
}

export async function desempenho(dias = 30, campanhaId = null) {
  const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
  let q = db.from("mkt_metricas").select("*, mkt_campanhas(nome, canal_id, orcamento_diario, status), mkt_criativos(formato, variante, titulo)").gte("data", desde).limit(20000);
  if (campanhaId) q = q.eq("campanha_id", campanhaId);
  const { data, error } = await q;
  if (error) throw error;
  const linhas = data ?? [];
  const grupo = (f) => { const m = new Map(); for (const l of linhas) { const k = f(l); if (k == null) continue; (m.get(k) ?? m.set(k, []).get(k)).push(l); } return m; };
  const porCampanha = [...grupo((l) => l.campanha_id)].map(([id, ls]) => ({ id, nome: ls[0].mkt_campanhas?.nome, canal: ls[0].mkt_campanhas?.canal_id, orcamento_diario: ls[0].mkt_campanhas?.orcamento_diario, ...agrega(ls) }));
  const porCriativo = [...grupo((l) => l.criativo_id)].map(([id, ls]) => ({ id, campanha_id: ls[0].campanha_id, campanha: ls[0].mkt_campanhas?.nome, formato: ls[0].mkt_criativos?.formato, variante: ls[0].mkt_criativos?.variante, titulo: ls[0].mkt_criativos?.titulo, ...agrega(ls) }));
  const porCanal = [...grupo((l) => l.mkt_campanhas?.canal_id ?? "sem_canal")].map(([canal, ls]) => ({ canal, ...agrega(ls) }));
  const porSegmento = [...grupo((l) => l.publico_segmento ? `${l.campanha_id}|${l.publico_segmento}` : null)].map(([k, ls]) => ({ campanha_id: k.split("|")[0], segmento: k.split("|")[1], ...agrega(ls) }));
  return { periodo_dias: dias, desde, total: agrega(linhas), linhas: linhas.length, porCampanha, porCriativo, porCanal, porSegmento };
}

export async function analisar(dias = 14) {
  const d = await desempenho(dias);
  const semana = new Date().toISOString().slice(0, 10).slice(0, 8);
  const recs = [];
  const rec = (r) => recs.push({ ...r, chave: `${r.tipo}:${r.campanha_id ?? ""}:${r.criativo_id ?? ""}:${r.sub ?? ""}:${semana}` });
  if (!d.linhas) return { ok: true, mensagem: "Sem métricas no período: importe resultados (CSV) ou conecte Meta/Google para sincronizar.", recomendacoes: 0 };

  const cpaMedio = div(d.total.gasto, d.total.conversoes);
  for (const c of d.porCampanha) {
    if (c.gasto >= 50 && c.cliques >= 50 && c.conversoes === 0)
      rec({ tipo: "rastreamento", campanha_id: c.id, prioridade: "alta", titulo: `${c.nome}: gasto sem nenhuma conversa iniciada`, justificativa: `R$ ${c.gasto} gastos e ${c.cliques} cliques sem conversa registrada. Verifique se o botão leva ao WhatsApp certo e se a métrica de conversas está sendo medida antes de continuar investindo.`, dados: c });
    if (cpaMedio && c.conversoes >= 3 && c.cpa > cpaMedio * 1.5)
      rec({ tipo: "reduzir_orcamento", campanha_id: c.id, prioridade: "media", titulo: `${c.nome}: custo por conversa ${Math.round((c.cpa / cpaMedio - 1) * 100)}% acima da média`, justificativa: `Custo por conversa R$ ${c.cpa} contra média geral R$ ${r2(cpaMedio)}. Reduzir orçamento ou revisar público/criativos.`, dados: { campanha: c, cpa_medio: r2(cpaMedio) } });
    if (cpaMedio && c.conversoes >= 5 && c.cpa <= cpaMedio * 0.7)
      rec({ tipo: "aumentar_orcamento", campanha_id: c.id, prioridade: "media", titulo: `${c.nome}: conversas ${Math.round((1 - c.cpa / cpaMedio) * 100)}% mais baratas que a média`, justificativa: `Custo por conversa R$ ${c.cpa} contra média R$ ${r2(cpaMedio)}. Oportunidade de escala gradual (até 20% por vez), respeitando os limites e com aprovação.`, dados: { campanha: c, cpa_medio: r2(cpaMedio) } });
  }
  // criativos: CTR baixo, saturação, vencedor de teste A/B
  const porCamp = new Map();
  for (const cr of d.porCriativo) (porCamp.get(cr.campanha_id) ?? porCamp.set(cr.campanha_id, []).get(cr.campanha_id)).push(cr);
  for (const [campId, lista] of porCamp) {
    const tot = lista.reduce((s, x) => ({ c: s.c + x.cliques, i: s.i + x.impressoes }), { c: 0, i: 0 });
    const ctrCamp = div(tot.c * 100, tot.i);
    for (const cr of lista) {
      if (ctrCamp && cr.impressoes >= 1000 && cr.ctr < ctrCamp * 0.5)
        rec({ tipo: "trocar_criativo", campanha_id: campId, criativo_id: cr.id, prioridade: "media", titulo: `Criativo ${cr.formato} ${cr.variante} com CTR baixo`, justificativa: `CTR ${cr.ctr}% contra ${r2(ctrCamp)}% da campanha, com ${cr.impressoes} impressões. Pausar e substituir por nova variação.`, dados: cr });
      if (cr.frequencia != null && cr.frequencia >= 3.5)
        rec({ tipo: "trocar_criativo", sub: "saturado", campanha_id: campId, criativo_id: cr.id, prioridade: "media", titulo: `Criativo ${cr.formato} ${cr.variante} saturado`, justificativa: `Frequência média ${cr.frequencia}: o mesmo público está vendo o anúncio muitas vezes. Renovar o criativo.`, dados: cr });
    }
    const ordenados = lista.filter((x) => x.impressoes >= 500).sort((a, b) => (b.ctr ?? 0) - (a.ctr ?? 0));
    if (ordenados.length >= 2) {
      const [a, b] = ordenados, p = pValor(a.cliques, a.impressoes, b.cliques, b.impressoes);
      if (p < 0.05) rec({ tipo: "teste_ab", campanha_id: campId, criativo_id: a.id, prioridade: "baixa", titulo: `Teste A/B: variante ${a.variante} vence (CTR ${a.ctr}% vs ${b.ctr}%)`, justificativa: `Diferença estatisticamente significativa (p${p < 0.0001 ? " < 0,0001" : "=" + r2(p)}). Concentrar verba na variante ${a.variante} e criar nova variação para testar contra ela.`, dados: { vencedor: a, segundo: b, p_valor: p } });
    }
  }
  // públicos
  for (const s of d.porSegmento) {
    if (cpaMedio && s.conversoes >= 3 && s.cpa < cpaMedio * 0.7)
      rec({ tipo: "publico", sub: s.segmento, campanha_id: s.campanha_id, prioridade: "baixa", titulo: `Público "${s.segmento}" converte melhor`, justificativa: `Custo por conversa R$ ${s.cpa} contra média R$ ${r2(cpaMedio)}. Criar conjunto dedicado a esse público.`, dados: s });
  }
  let novas = 0;
  for (const r of recs) {
    const { sub, ...linha } = r;
    const { error } = await db.from("mkt_recomendacoes").insert(linha);
    if (!error) novas++;
  }
  return { ok: true, metricas_analisadas: d.linhas, recomendacoes_encontradas: recs.length, novas, total: d.total };
}
