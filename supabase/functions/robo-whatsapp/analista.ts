// Analista: auditoria de conversas, identificação de padrões e treinamento da base de conhecimento.
// Tudo que ele produz entra como SUGESTÃO/RASCUNHO para aprovação — nada é publicado sozinho.
import { claude, db, extrairJSON, textoDe } from "./comum.ts";

export async function auditar(horas = 24) {
  const desde = new Date(Date.now() - horas * 3600e3).toISOString();
  const { data: msgs } = await db.from("mensagens").select("contato_id, direcao, autor, texto, criado_em").gte("criado_em", desde).order("criado_em").limit(3000);
  const porContato = new Map<string, string[]>();
  for (const m of msgs ?? []) {
    const l = porContato.get(m.contato_id) ?? [];
    l.push(`${m.autor === "cliente" ? "CLIENTE" : m.autor === "robo" ? "ROBÔ" : "HUMANO"}: ${m.texto}`);
    porContato.set(m.contato_id, l);
  }
  if (!porContato.size) return { ok: true, conversas: 0, mensagem: "Sem conversas no período" }; // sem conversa = nenhum gasto com IA
  let corpus = "", n = 0;
  for (const [id, l] of porContato) {
    const bloco = `\n### Conversa ${id.slice(0, 8)}\n${l.slice(-30).join("\n")}\n`;
    if (corpus.length + bloco.length > 70000) break;
    corpus += bloco; n++;
  }
  const { data: kb } = await db.from("base_conhecimento").select("pergunta").neq("status", "arquivado");
  const { data: pend } = await db.from("sugestoes").select("titulo").eq("status", "pendente");
  const system = `Você é o auditor de qualidade e analista comercial de uma casa de apostas (AboboraBet). Analise as conversas de WhatsApp entre clientes, robô e humanos.
Identifique: erros de atendimento, vendas perdidas, oportunidades negligenciadas, respostas inadequadas, falhas de processo, dúvidas e objeções recorrentes, e qualquer violação de jogo responsável (promessa de ganho, pressão, atendimento a possível menor) — estas têm prioridade alta.
Não transforme uma única conversa em regra geral: em "evidencia" diga quantas conversas mostram o padrão.
Não repita sugestões já existentes. Perguntas já na base: ${(kb ?? []).map((k) => k.pergunta).join(" | ")}. Sugestões já pendentes: ${(pend ?? []).map((p) => p.titulo).join(" | ")}.
Responda SOMENTE com JSON válido:
{"resumo": "texto curto", "achados": [{"tipo": "erro|venda_perdida|oportunidade|processo|jogo_responsavel", "descricao": "", "conversas": n}],
 "sugestoes": [{"tipo": "faq|objecao|script|prompt|processo|erro|venda|suporte", "titulo": "", "problema": "", "evidencia": "", "impacto": "", "solucao": "", "prioridade": "baixa|media|alta",
   "payload": {"pergunta": "(só para faq/objecao)", "resposta": "(só para faq/objecao)", "categoria": "FAQ|Objeções|Vendas|Suporte|Processos|Jogo responsável", "trecho_prompt": "(só para prompt/script: texto a acrescentar no prompt)"}}]}`;
  const r = await claude({ system, messages: [{ role: "user", content: `Conversas das últimas ${horas}h:\n${corpus}` }], max_tokens: 4000, model: Deno.env.get("CLAUDE_MODEL_ANALISTA") ?? undefined });
  const j = extrairJSON(textoDe(r));
  const { data: aud, error } = await db.from("auditorias").insert({ periodo_inicio: desde, periodo_fim: new Date().toISOString(), conversas_analisadas: n, resumo: j.resumo, achados: j.achados ?? [] }).select("id").single();
  if (error) throw error;
  const tipos = ["faq", "objecao", "script", "prompt", "processo", "erro", "venda", "suporte"];
  const linhas = (j.sugestoes ?? []).filter((s: any) => s?.titulo).map((s: any) => ({
    tipo: tipos.includes(s.tipo) ? s.tipo : "processo", titulo: String(s.titulo).slice(0, 200), problema: s.problema, evidencia: s.evidencia, impacto: s.impacto, solucao: s.solucao,
    prioridade: ["baixa", "media", "alta"].includes(s.prioridade) ? s.prioridade : "media", payload: { ...(s.payload ?? {}), auditoria_id: aud.id }, origem: "analista" }));
  if (linhas.length) { const { error: e2 } = await db.from("sugestoes").insert(linhas); if (e2) throw e2; }
  return { ok: true, conversas: n, achados: (j.achados ?? []).length, sugestoes: linhas.length, auditoria_id: aud.id };
}

export async function treinar(texto: string, autorId: string | null) {
  const t = (texto ?? "").trim().slice(0, 40000);
  if (t.length < 20) return { ok: false, erro: "Texto muito curto" };
  const system = `Você transforma material de treinamento de uma casa de apostas (AboboraBet) em itens de base de conhecimento para o atendente virtual.
Cada item: uma pergunta que o cliente ou atendente faria e a resposta oficial, fiel ao material — não invente regras, valores, bônus ou prazos que não estejam no texto.
Descarte trechos que prometam ganhos ou incentivem aposta irresponsável e liste-os em "descartados".
Responda SOMENTE com JSON: {"itens": [{"pergunta": "", "resposta": "", "categoria": "FAQ|Objeções|Vendas|Suporte|Processos|Produtos|Atendimento|Jogo responsável"}], "descartados": [""]}`;
  const r = await claude({ system, messages: [{ role: "user", content: t }], max_tokens: 4000, model: Deno.env.get("CLAUDE_MODEL_ANALISTA") ?? undefined });
  const j = extrairJSON(textoDe(r));
  const cats = ["FAQ", "Objeções", "Vendas", "Suporte", "Processos", "Produtos", "Atendimento", "Jogo responsável"];
  const linhas = (j.itens ?? []).filter((i: any) => i?.pergunta && i?.resposta).map((i: any) => ({
    pergunta: i.pergunta, resposta: i.resposta, categoria: cats.includes(i.categoria) ? i.categoria : "FAQ", status: "rascunho", origem: "treinamento", atualizado_por: autorId }));
  if (linhas.length) { const { error } = await db.from("base_conhecimento").insert(linhas); if (error) throw error; }
  return { ok: true, rascunhos_criados: linhas.length, descartados: j.descartados ?? [] };
}
