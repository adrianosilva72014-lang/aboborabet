// Utilidades comuns do Marketing AI
import { createClient } from "npm:@supabase/supabase-js@2";
import { chamarGroq } from "./groq.ts";

export const env = (k, d = "") => Deno.env.get(k) ?? d;
export const SUPABASE_URL = env("SUPABASE_URL");
export const db = createClient(SUPABASE_URL, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
export const PAINEL_URL = env("PAINEL_URL", "https://abobora-controle-pro.onrender.com");
export const FN_URL = `${SUPABASE_URL}/functions/v1/marketing-ai`;

export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
export const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });

export async function logErro(origem, e, detalhe) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error("[mkt]", origem, msg);
  try { await db.from("erros").insert({ origem: `marketing:${origem}`, mensagem: msg.slice(0, 1000), detalhe: detalhe ? JSON.parse(JSON.stringify(detalhe)) : (e instanceof Error ? { stack: e.stack } : null) }); } catch (_) { /* ignora */ }
}

export async function historico(campanhaId, ator, acao, detalhe) {
  await db.from("mkt_historico").insert({ campanha_id: campanhaId, ator, acao, detalhe: detalhe ?? null });
}

export async function getConfig(chave, padrao) {
  const { data } = await db.from("config").select("valor").eq("chave", chave).maybeSingle();
  return data?.valor ?? padrao;
}

// Valida o login (assinatura conferida pelo Supabase) e devolve o membro com o nível de segurança da sessão:
// aal2 = entrou com o código do autenticador.
export async function gerentePorJWT(req) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data?.user) return null;
  const { data: m } = await db.from("equipe").select("*").eq("id", data.user.id).maybeSingle();
  if (!m || !["gerente", "admin"].includes(m.papel)) return null;
  let aal = "aal1";
  try { aal = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal ?? "aal1"; } catch (_) { /* mantém aal1 */ }
  return { ...m, aal, token };
}

export class ErroHttp extends Error { constructor(msg, status = 400, dados = null) { super(msg); this.status = status; this.dados = dados; } }
export const exigirCodigo = (m) => { if (m?.aal !== "aal2") throw new ErroHttp("Confirme com o código do autenticador (Google Authenticator). Se ainda não ativou, vá em Segurança.", 403, { precisa_codigo: true }); };

let segredoCron = null;
export async function cronOk(req) {
  const h = req.headers.get("x-cron-secret");
  if (!h) return false;
  if (segredoCron === null) {
    const { data } = await db.from("segredos_internos").select("valor").eq("chave", "cron_secret").maybeSingle();
    segredoCron = data?.valor ?? "";
  }
  return !!segredoCron && h === segredoCron;
}

export async function claude({ system, messages, tools, max_tokens = 4000 }) {
  const key = env("ANTHROPIC_API_KEY");
  if (!key && env("GROQ_API_KEY")) return await chamarGroq({ system, messages, tools, max_tokens }, env, (ms) => new Promise((r) => setTimeout(r, ms))); // IA grátis
  if (!key) throw new Error("Nenhuma IA configurada: cadastre GROQ_API_KEY (grátis) ou ANTHROPIC_API_KEY nos Secrets do Supabase");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    // Economia: modelo mais barato por padrão (troque com o secret CLAUDE_MODEL) e cache do prompt fixo e das ferramentas
    body: JSON.stringify({ model: env("CLAUDE_MODEL_MARKETING", env("CLAUDE_MODEL", "claude-haiku-5-5")), max_tokens,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], messages,
      ...(tools?.length ? { tools: tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: "ephemeral" } } : t)) } : {}) }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Claude API ${r.status}: ${JSON.stringify(j).slice(0, 400)}`);
  return j;
}

export const modeloIA = () => env("ANTHROPIC_API_KEY") ? env("CLAUDE_MODEL_MARKETING", env("CLAUDE_MODEL", "claude-haiku-5-5")) : env("GROQ_API_KEY") ? `groq:${env("GROQ_MODEL", "openai/gpt-oss-120b")}` : "nenhuma";
export const num = (v) => Number(v ?? 0) || 0;
export const div = (a, b) => (b ? a / b : null);
export const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
