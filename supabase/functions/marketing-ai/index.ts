// MARKETING AI + ROBÔ ULTRA CONTROLE (Supabase Edge Function)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { CORS, ErroHttp, PAINEL_URL, cronOk, gerentePorJWT, json, logErro } from "./base.ts";
import { verificarCampanha } from "./conformidade.ts";
import { analisar, desempenho } from "./analise.ts";
import { atualizarStatus, iniciarOAuth, retornoOAuth, sincronizarMetricas, testarConexao } from "./conectores.ts";
import { aprovarCampanha, publicarCampanha, statusCampanha } from "./acoes.ts";
import { aprovarTarefa, conversar as conversarAssistente, recusarTarefa } from "./assistente.ts";
import { _exec, conversar } from "./agente.ts";
import { arteSVG } from "./artes.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const rota = url.pathname.replace(/^.*\/marketing-ai/, "") || "/";
  try {
    // ---------- públicas (sem segredos) ----------
    if (rota === "/" && req.method === "GET") return json({ online: true, modulo: "marketing-ai", versao: 3, canais: ["meta", "google"], robo_ultra_controle: true, modelo_ia: Deno.env.get("CLAUDE_MODEL_MARKETING") ?? Deno.env.get("CLAUDE_MODEL") ?? "claude-haiku-5-5" });
    const oauth = rota.match(/^\/oauth\/(meta|google)\/retorno$/);
    if (oauth && req.method === "GET") {
      try { await retornoOAuth(oauth[1], url.searchParams); }
      catch (e) { await logErro(`oauth_${oauth[1]}`, e); }
      return new Response(null, { status: 302, headers: { Location: `${PAINEL_URL}/marketing.html#conexoes` } });
    }

    // ---------- agendador (pg_cron) ----------
    if (rota === "/cron" && req.method === "POST") {
      if (!(await cronOk(req))) return json({ erro: "não autorizado" }, 401);
      const sinc = await sincronizarMetricas(7);
      const ana = await analisar(14);
      return json({ sincronizacao: sinc, analise: ana });
    }

    // ---------- demais rotas: gerente/admin ----------
    const m = await gerentePorJWT(req);
    const teste = !m && (await cronOk(req)); // testes automatizados usam o segredo interno
    if (!m && !teste) return json({ erro: "não autorizado" }, 401);
    const membro = m ?? { id: null, nome: "teste-automatizado", papel: "admin", aal: "aal1" };
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};

    if (rota === "/chat") {
      if (!body.mensagem?.trim()) return json({ erro: "mensagem vazia" }, 400);
      return json(await conversar(membro, body.mensagem.trim().slice(0, 4000)));
    }
    if (rota === "/ferramenta" && teste) return json(await _exec(body.nome, body.entrada ?? {}, membro)); // só para testes internos
    if (rota === "/conformidade") return json(await verificarCampanha(body.campanha_id, membro.nome ?? "gerente"));
    if (rota === "/desempenho") return json(await desempenho(Number(body.dias) || 30, body.campanha_id ?? null));
    if (rota === "/analisar") return json(await analisar(Number(body.dias) || 14));
    if (rota === "/conexoes") return json(await atualizarStatus());
    if (rota === "/conexoes/testar") return json(await testarConexao(body.canal));
    if (rota === "/oauth/iniciar") return json(await iniciarOAuth(body.canal, membro.id));
    if (rota === "/sincronizar") return json(await sincronizarMetricas(Number(body.dias) || 7));
    if (rota === "/arte/previa") return new Response(arteSVG(body), { headers: { ...CORS, "Content-Type": "image/svg+xml" } });

    // ---------- ações sensíveis: gerente logado + código do autenticador ----------
    if (rota === "/aprovar") { if (!m) return json({ erro: "Exige gerente logado" }, 403); return json(await aprovarCampanha(body.campanha_id, m, !!body.confirmo_pendencias)); }
    if (rota === "/publicar") { if (!m) return json({ erro: "Exige gerente logado" }, 403); return json(await publicarCampanha(body.campanha_id, m)); }
    if (rota === "/status-externo") { if (!m) return json({ erro: "Exige gerente logado" }, 403); return json(await statusCampanha(body.campanha_id, m, !!body.ativar)); }

    // ---------- robô Ultra Controle (assistente) ----------
    if (rota === "/assistente/chat") {
      if (!m) return json({ erro: "Exige gerente logado" }, 403);
      if (!body.mensagem?.trim()) return json({ erro: "mensagem vazia" }, 400);
      return json(await conversarAssistente(m, body.mensagem.trim().slice(0, 4000)));
    }
    if (rota === "/assistente/aprovar") { if (!m) return json({ erro: "Exige gerente logado" }, 403); return json(await aprovarTarefa(body.tarefa_id, m)); }
    if (rota === "/assistente/recusar") { if (!m) return json({ erro: "Exige gerente logado" }, 403); return json(await recusarTarefa(body.tarefa_id, m)); }

    return json({ erro: "rota não encontrada" }, 404);
  } catch (e) {
    if (e instanceof ErroHttp) return json({ ok: false, erro: e.message, ...(e.dados ?? {}) }, e.status);
    await logErro(`rota ${rota}`, e);
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
