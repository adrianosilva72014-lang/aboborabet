import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { db, dentroJanela, enviarWhats, env, getConfig, logErro, membroPorWhats, modeloIA, sleep, so_digitos, usaKapso } from "./comum.ts";
import { gerarFollowup, responder } from "./cerebro.ts";
import { lerPainel } from "./abobora777.ts";
import { auditar, treinar } from "./analista.ts";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function membroPorJWT(req: Request, minimo: "equipe" | "gerente") {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data?.user) return null;
  const { data: m } = await db.from("equipe").select("*").eq("id", data.user.id).maybeSingle();
  if (!m || m.papel === "pendente") return null;
  if (minimo === "gerente" && !["gerente", "admin"].includes(m.papel)) return null;
  return m;
}

// Segredos internos: gerados no banco (tabela segredos_internos, invisível ao painel)
const cacheSegredo = new Map<string, string>();
async function segredo(chave: string) {
  if (!cacheSegredo.has(chave)) {
    const { data } = await db.from("segredos_internos").select("valor").eq("chave", chave).maybeSingle();
    cacheSegredo.set(chave, data?.valor ?? "");
  }
  return cacheSegredo.get(chave)!;
}
async function cronOk(req: Request) {
  const h = req.headers.get("x-cron-secret");
  if (!h) return false;
  const s = await segredo("cron_secret");
  return !!s && h === s;
}
// Token de verificação do webhook: usa o secret se existir; senão o gerado automaticamente (mostrado ao gerente no painel)
const verifyToken = async () => env("WHATSAPP_VERIFY_TOKEN") || (await segredo("whatsapp_verify_token"));

async function hmacHex(segredo: string, corpo: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(corpo)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function igual(a: string, b: string) { // comparação em tempo constante
  if (!a || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// Assinatura obrigatória: Kapso (X-Webhook-Signature, hex) ou Meta (X-Hub-Signature-256: sha256=hex). Sem segredo = recusa.
async function assinaturaValida(req: Request, corpo: string) {
  const kapsoSig = req.headers.get("x-webhook-signature");
  if (kapsoSig) return !!env("KAPSO_WEBHOOK_SECRET") && igual(kapsoSig.replace(/^sha256=/, "").toLowerCase(), await hmacHex(env("KAPSO_WEBHOOK_SECRET"), corpo));
  const segredo = env("META_APP_SECRET");
  if (!segredo) return false;
  return igual((req.headers.get("x-hub-signature-256") ?? "").replace("sha256=", ""), await hmacHex(segredo, corpo));
}

// Kapso (formato próprio v2): converte para o formato da Meta que o robô já entende
async function processarKapso(evento: string, body: any) {
  const itens = body?.batch && Array.isArray(body.data) ? body.data : [body];
  const tarefas: Promise<unknown>[] = [];
  for (const it of itens) {
    const m = it?.message ?? {}, conv = it?.conversation ?? {}, k = m.kapso ?? {};
    if (k.origin === "business_app" && k.direction === "outbound") { // você respondeu pelo app no celular
      tarefas.push(registrarRespostaApp(so_digitos(m.to ?? conv.phone_number ?? ""), m, conv).catch((e) => logErro("kapso_eco", e)));
      continue;
    }
    if (evento === "whatsapp.message.received" || (k.direction === "inbound" && !evento.startsWith("whatsapp.message."))) {
      const de = so_digitos(m.from ?? conv.phone_number ?? "");
      if (!de || !m.id) { tarefas.push(logErro("kapso_webhook", "mensagem sem telefone do cliente", { evento, id: m.id })); continue; }
      tarefas.push(processarEntrada({ ...m, from: de }, conv.contact_name).catch((e) => logErro("webhook", e)));
    } else if (/^whatsapp\.message\.(sent|delivered|read|failed)$/.test(evento) && m.id) {
      tarefas.push(db.from("mensagens").update({ status_envio: evento.split(".")[2], erro: m.kapso?.error ?? m.errors?.[0]?.title ?? null }).eq("wa_message_id", m.id).then(() => null));
    }
  }
  return tarefas;
}
async function registrarRespostaApp(tel: string, m: any, conv: any) {
  if (!tel) return;
  const { data: c } = await db.from("contatos").select("id").eq("telefone", tel).maybeSingle();
  if (!c) return;
  const { error } = await db.from("mensagens").insert({ contato_id: c.id, wa_message_id: m.id ?? null, direcao: "saida", autor: "humano", texto: m.text?.body ?? m.kapso?.content ?? `[${m.type ?? "mensagem"} enviada pelo app]` });
  if (error && error.code !== "23505") throw error;
  if (!error) await db.from("contatos").update({ atendimento_humano: true, ultima_msg_em: new Date().toISOString() }).eq("id", c.id); // humano assumiu pelo celular
}

function extrairTexto(m: any): string {
  switch (m.type) {
    case "text": return m.text?.body ?? "";
    case "button": return m.button?.text ?? "";
    case "interactive": return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
    case "image": case "video": case "document": return `[cliente enviou ${m.type}${m[m.type]?.caption ? `: ${m[m.type].caption}` : ""}]`;
    case "audio": return "[cliente enviou um áudio — peça com gentileza para escrever, pois ainda não ouço áudios]";
    default: return `[cliente enviou ${m.type}]`;
  }
}

async function processarEntrada(msg: any, nomePerfil?: string) {
  const tel = msg.from as string, agora = new Date().toISOString();
  const texto = extrairTexto(msg);
  let { data: contato } = await db.from("contatos").select("*").eq("telefone", tel).maybeSingle();
  if (!contato) {
    const r = await db.from("contatos").insert({ telefone: tel, nome: nomePerfil ?? null, origem: "whatsapp", ultima_entrada_em: agora, ultima_msg_em: agora }).select().single();
    if (r.error) throw r.error; contato = r.data;
  } else {
    await db.from("contatos").update({ ultima_entrada_em: agora, ultima_msg_em: agora, ...(contato.nome ? {} : { nome: nomePerfil }) }).eq("id", contato.id);
    contato.ultima_entrada_em = agora;
  }
  const { error } = await db.from("mensagens").insert({ contato_id: contato.id, wa_message_id: msg.id, direcao: "entrada", autor: "cliente", texto });
  if (error) { if (error.code === "23505") return; throw error; } // 23505 = reenvio duplicado da Meta

  const membro = await membroPorWhats(tel);
  if (!membro) {
    if (contato.atendimento_humano || contato.etapa === "bloqueado") return; // humano atendendo / bloqueado
    if (!(await getConfig("robo_ativo", false))) return; // FUNCIONÁRIO DESLIGADO: a mensagem fica no painel para a equipe
  }
  await sleep(Math.min(10000, Math.max(0, Number(await getConfig("robo_espera_ms", 1500))))); // agrupa mensagens em sequência (ajustável em config.robo_espera_ms)
  const { data: ult } = await db.from("mensagens").select("wa_message_id").eq("contato_id", contato.id).eq("direcao", "entrada").order("criado_em", { ascending: false }).limit(1).single();
  if (ult?.wa_message_id !== msg.id) return; // uma mensagem mais nova vai responder tudo junto

  let resposta: string;
  try { resposta = await responder(contato, membro); }
  catch (e) { await logErro("cerebro", e, { contato: contato.id }); resposta = "Tive uma instabilidade aqui 🙏 Já pedi ajuda pra equipe e logo alguém te responde."; }
  if (!resposta) return;
  const env1 = await enviarWhats(tel, resposta);
  await db.from("mensagens").insert({ contato_id: contato.id, wa_message_id: env1.id ?? null, direcao: "saida", autor: "robo", texto: resposta, status_envio: env1.ok ? "enviado" : "falhou", erro: env1.erro ?? null });
}

async function rodarFollowups() {
  const robo = await getConfig("robo_ativo", false);
  const maxSemana = Number(await getConfig("followup_max_por_contato_semana", 2));
  const { data: lista, error } = await db.from("followups").select("*, contatos(*)").eq("status", "pendente").lte("agendado_para", new Date().toISOString()).order("agendado_para").limit(20);
  if (error) throw error;
  const res = { processados: 0, enviados: 0, cancelados: 0, fora_janela: 0, aguardando_robo: 0 };
  for (const f of lista ?? []) {
    res.processados++;
    const c = f.contatos;
    const marcar = (status: string, erro?: string) => db.from("followups").update({ status, erro: erro ?? null, ...(status === "enviado" ? { enviado_em: new Date().toISOString() } : {}) }).eq("id", f.id);
    if (!c.aceita_contato || c.autoexclusao || c.etapa === "bloqueado") { await marcar("cancelado", "cliente não aceita contato"); res.cancelados++; continue; }
    if (!dentroJanela(c)) { await marcar("fora_janela", "Fora da janela de 24h do WhatsApp: exige modelo (template) aprovado pela Meta ou contato manual"); res.fora_janela++; continue; }
    if (!robo) { res.aguardando_robo++; continue; }
    const { count } = await db.from("followups").select("id", { count: "exact", head: true }).eq("contato_id", c.id).eq("status", "enviado").gte("enviado_em", new Date(Date.now() - 7 * 864e5).toISOString());
    if ((count ?? 0) >= maxSemana) { await marcar("cancelado", "limite semanal de follow-ups"); res.cancelados++; continue; }
    try {
      const texto = await gerarFollowup(c, f.objetivo);
      const r = await enviarWhats(c.telefone, texto);
      await db.from("mensagens").insert({ contato_id: c.id, wa_message_id: r.id ?? null, direcao: "saida", autor: "robo", texto, status_envio: r.ok ? "enviado" : "falhou", erro: r.erro ?? null });
      await marcar(r.ok ? "enviado" : "falhou", r.erro); if (r.ok) res.enviados++;
    } catch (e) { await logErro("followup", e, { id: f.id }); await marcar("falhou", String(e)); }
  }
  return res;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const rota = new URL(req.url).pathname.replace(/^.*\/robo-whatsapp/, "") || "/";
  try {
    // ---------- webhook do WhatsApp ----------
    if (rota === "/" && req.method === "GET") {
      const u = new URL(req.url);
      const vt = await verifyToken();
      if (u.searchParams.get("hub.mode") === "subscribe") {
        return vt && u.searchParams.get("hub.verify_token") === vt
          ? new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("token inválido", { status: 403 });
      }
      return json({ online: true, versao: 7, numero_id: String(await getConfig("whatsapp_phone_number_id", "") || env("WHATSAPP_PHONE_NUMBER_ID")), funcionario_ativo: await getConfig("robo_ativo", false),
        modelo_ia: modeloIA(),
        whatsapp_via: usaKapso() ? "kapso" : env("WHATSAPP_TOKEN") ? "meta" : "nenhum",
        configurado: { whatsapp: !!((env("WHATSAPP_TOKEN") || env("KAPSO_API_KEY")) && env("WHATSAPP_PHONE_NUMBER_ID")), assinatura_meta: !!(env("META_APP_SECRET") || env("KAPSO_WEBHOOK_SECRET")), verify_token: !!vt,
          claude: !!(env("ANTHROPIC_API_KEY") || env("GROQ_API_KEY")), ia_gratis: !env("ANTHROPIC_API_KEY") && !!env("GROQ_API_KEY"), painel_abobora777: !!(env("ABOBORA_EMAIL") && env("ABOBORA_SENHA")), alertas_admin: !!env("ADMIN_NUMBERS") } });
    }
    if (rota === "/" && req.method === "POST") {
      const corpo = await req.text();
      if (!(await assinaturaValida(req, corpo))) { await logErro("webhook_assinatura", "assinatura recusada", { evento: req.headers.get("x-webhook-event") }); return new Response("assinatura inválida ou META_APP_SECRET ausente", { status: 401 }); }
      const body = JSON.parse(corpo || "{}");
      const tarefas: Promise<unknown>[] = body.entry ? [] : await processarKapso(req.headers.get("x-webhook-event") ?? "", body);
      for (const e of body.entry ?? []) for (const ch of e.changes ?? []) {
        const v = ch.value ?? {};
        const nome = v.contacts?.[0]?.profile?.name;
        for (const m of v.messages ?? []) tarefas.push(processarEntrada(m, nome).catch((err) => logErro("webhook", err)));
        for (const s of v.statuses ?? []) tarefas.push(db.from("mensagens").update({ status_envio: s.status, erro: s.errors?.[0]?.title ?? null }).eq("wa_message_id", s.id).then(() => null));
      }
      EdgeRuntime.waitUntil(Promise.all(tarefas));
      return new Response("ok", { status: 200 });
    }

    // ---------- painel: dados para configurar o webhook na Meta (só gerente/admin) ----------
    if (rota === "/config-webhook" && req.method === "GET") {
      if (!(await membroPorJWT(req, "gerente"))) return json({ erro: "não autorizado" }, 401);
      return json({ webhook_url: `${env("SUPABASE_URL")}/functions/v1/robo-whatsapp`, verify_token: await verifyToken(), campo: "messages" });
    }

    // ---------- painel: atendente humano envia mensagem ----------
    if (rota === "/enviar" && req.method === "POST") {
      const m = await membroPorJWT(req, "equipe"); if (!m) return json({ erro: "não autorizado" }, 401);
      const { contato_id, texto, assumir } = await req.json();
      if (!contato_id || !texto?.trim()) return json({ erro: "contato_id e texto obrigatórios" }, 400);
      const { data: c } = await db.from("contatos").select("*").eq("id", contato_id).single();
      if (!c) return json({ erro: "contato não encontrado" }, 404);
      if (!dentroJanela(c)) return json({ erro: "Fora da janela de 24h do WhatsApp: o cliente precisa falar primeiro, ou é preciso um modelo aprovado pela Meta." }, 409);
      const r = await enviarWhats(c.telefone, texto.trim());
      await db.from("mensagens").insert({ contato_id, wa_message_id: r.id ?? null, direcao: "saida", autor: "humano", equipe_id: m.id, texto: texto.trim(), status_envio: r.ok ? "enviado" : "falhou", erro: r.erro ?? null });
      if (assumir) await db.from("contatos").update({ atendimento_humano: true }).eq("id", contato_id);
      await db.from("log_acoes").insert({ ator: m.id, acao: "enviar_mensagem", alvo: contato_id });
      return json(r.ok ? { ok: true } : { ok: false, erro: r.erro }, r.ok ? 200 : 502);
    }

    // ---------- agendador (pg_cron) ----------
    if (rota === "/followups" && req.method === "POST") {
      if (!(await cronOk(req)) && !(await membroPorJWT(req, "gerente"))) return json({ erro: "não autorizado" }, 401);
      return json(await rodarFollowups());
    }

    // ---------- analista / treinamento ----------
    if (rota === "/analista" && req.method === "POST") {
      const m = await membroPorJWT(req, "gerente");
      if (!m && !(await cronOk(req))) return json({ erro: "não autorizado" }, 401);
      const b = await req.json().catch(() => ({}));
      if (b.modo === "treinar") return json(await treinar(b.texto, m?.id ?? null));
      return json(await auditar(Number(b.horas) || 24));
    }

    // ---------- teste do conector abobora777 ----------
    if (rota === "/painel-abobora" && req.method === "POST") {
      if (!(await membroPorJWT(req, "gerente"))) return json({ erro: "não autorizado" }, 401);
      const b = await req.json().catch(() => ({}));
      return json(await lerPainel(b.caminho));
    }
    return json({ erro: "rota não encontrada" }, 404);
  } catch (e) {
    await logErro(`rota ${rota}`, e);
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
