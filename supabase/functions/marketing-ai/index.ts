// MARKETING AI — Autonomous Ads Manager (Supabase Edge Function)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { CORS, PAINEL_URL, cronOk, db, getConfig, gerentePorJWT, historico, json, logErro } from "./base.ts";
import { verificarCampanha } from "./conformidade.ts";
import { analisar, desempenho } from "./analise.ts";
import { alterarStatusExterno, atualizarStatus, iniciarOAuth, publicarGoogle, publicarMeta, retornoOAuth, sincronizarMetricas, testarConexao } from "./conectores.ts";
import { _exec, conversar } from "./agente.ts";
import { arteSVG } from "./artes.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const rota = url.pathname.replace(/^.*\/marketing-ai/, "") || "/";
  try {
    // ---------- públicas (sem segredos) ----------
    if (rota === "/" && req.method === "GET") return json({ online: true, modulo: "marketing-ai", versao: 1 });
    const oauth = rota.match(/^\/oauth\/(meta|google)\/retorno$/);
    if (oauth && req.method === "GET") {
      let destino = `${PAINEL_URL}/marketing.html#conexoes`;
      try { await retornoOAuth(oauth[1], url.searchParams); }
      catch (e) { await logErro(`oauth_${oauth[1]}`, e); }
      return new Response(null, { status: 302, headers: { Location: destino } });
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
    const membro = m ?? { id: null, nome: "teste-automatizado", papel: "admin" };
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

    if (rota === "/aprovar") {
      if (!m) return json({ erro: "Aprovação exige um gerente logado" }, 403);
      const conf = await verificarCampanha(body.campanha_id, `${m.nome} (pré-aprovação)`);
      if (!conf.aprovado) return json({ ok: false, erro: "A conformidade tem falhas", conformidade: conf }, 409);
      if (conf.pendentes && !body.confirmo_pendencias) return json({ ok: false, erro: "Há itens pendentes de verificação manual; confirme que verificou", conformidade: conf }, 409);
      await db.from("mkt_campanhas").update({ status: "aprovada", aprovado_por: m.id, aprovado_em: new Date().toISOString() }).eq("id", body.campanha_id);
      await db.from("mkt_criativos").update({ status: "aprovado" }).eq("campanha_id", body.campanha_id).eq("status", "rascunho").eq("conformidade->>ok", "true");
      await historico(body.campanha_id, m.nome ?? m.email, "aprovar", { pendencias_confirmadas: conf.pendentes });
      return json({ ok: true });
    }

    if (rota === "/publicar") {
      if (!m) return json({ erro: "Publicação exige um gerente logado" }, 403);
      const { data: c } = await db.from("mkt_campanhas").select("*").eq("id", body.campanha_id).single();
      if (!c) return json({ erro: "Campanha não encontrada" }, 404);
      if (c.status !== "aprovada") return json({ ok: false, erro: `Só campanhas aprovadas podem ser publicadas (status atual: ${c.status})` }, 409);
      const chave = `publicar:${c.id}:${c.aprovado_em}`;
      const { error: dup } = await db.from("mkt_acoes").insert({ chave, campanha_id: c.id, tipo: "publicar", solicitado_por: m.id, status: "executando" });
      if (dup) return json({ ok: false, erro: "Esta publicação já foi solicitada (proteção contra duplicidade)" }, 409);
      const { data: canal } = await db.from("mkt_canais").select("*").eq("id", c.canal_id).single();
      try {
        if (canal.integracao === "manual") {
          if (!body.confirmo_publicacao_manual) throw new Error("Canal manual: publique na plataforma do canal e confirme aqui");
          await db.from("mkt_campanhas").update({ status: "ativa", externo_id: body.referencia_externa ?? null }).eq("id", c.id);
          await db.from("mkt_acoes").update({ status: "ok", resultado: { manual: true }, concluido_em: new Date().toISOString() }).eq("chave", chave);
          await historico(c.id, m.nome, "publicacao_manual_confirmada", { referencia: body.referencia_externa });
          return json({ ok: true, manual: true });
        }
        const { data: con } = await db.from("mkt_conexoes").select("status").eq("canal_id", c.canal_id).single();
        if (con?.status !== "conectado") throw new Error(`${canal.nome} não está conectado (status: ${con?.status}). Conecte na Central de Conexões.`);
        const pausado = await getConfig("mkt_publicar_pausado", true);
        const { data: crs } = await db.from("mkt_criativos").select("*").eq("campanha_id", c.id).eq("status", "aprovado");
        await db.from("mkt_campanhas").update({ status: "publicando" }).eq("id", c.id);
        const r = c.canal_id === "meta" ? await publicarMeta(c, crs ?? [], pausado) : await publicarGoogle(c, crs ?? [], pausado);
        await db.from("mkt_campanhas").update({ status: pausado ? "pausada" : "ativa", externo_id: r.externo_id }).eq("id", c.id);
        await db.from("mkt_acoes").update({ status: "ok", resultado: r, concluido_em: new Date().toISOString() }).eq("chave", chave);
        await historico(c.id, m.nome, "publicar", r);
        return json({ ok: true, publicado_pausado: pausado, ...r });
      } catch (e) {
        await db.from("mkt_acoes").delete().eq("chave", chave); // permite tentar de novo
        if (c.status === "aprovada") await db.from("mkt_campanhas").update({ status: "aprovada" }).eq("id", c.id);
        await logErro("publicar", e, { campanha: c.id });
        return json({ ok: false, erro: e.message }, 502);
      }
    }

    if (rota === "/status-externo") {
      if (!m) return json({ erro: "Exige gerente logado" }, 403);
      const { data: c } = await db.from("mkt_campanhas").select("*").eq("id", body.campanha_id).single();
      if (!c || !["ativa", "pausada"].includes(c.status)) return json({ erro: "Campanha não está publicada" }, 409);
      if (body.ativar && (await getConfig("mkt_exige_aprovacao_humana", true)) && !c.aprovado_por) return json({ erro: "Campanha sem aprovação" }, 409);
      const canal = (await db.from("mkt_canais").select("integracao").eq("id", c.canal_id).single()).data;
      if (canal?.integracao === "api") await alterarStatusExterno(c, !!body.ativar);
      await db.from("mkt_campanhas").update({ status: body.ativar ? "ativa" : "pausada" }).eq("id", c.id);
      await historico(c.id, m.nome, body.ativar ? "ativar" : "pausar", null);
      return json({ ok: true });
    }

    return json({ erro: "rota não encontrada" }, 404);
  } catch (e) {
    await logErro(`rota ${rota}`, e);
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
