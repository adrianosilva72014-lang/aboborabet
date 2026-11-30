// Utilidades comuns do Marketing AI
import { createClient } from "npm:@supabase/supabase-js@2";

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

export async function gerentePorJWT(req) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data?.user) return null;
  const { data: m } = await db.from("equipe").select("*").eq("id", data.user.id).maybeSingle();
  return m && ["gerente", "admin"].includes(m.papel) ? m : null;
}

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
  if (!key) throw new Error("ANTHROPIC_API_KEY não configurada nos Secrets do Supabase");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env("CLAUDE_MODEL_MARKETING", env("CLAUDE_MODEL", "claude-sonnet-5-5")), max_tokens, system, messages, ...(tools?.length ? { tools } : {}) }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Claude API ${r.status}: ${JSON.stringify(j).slice(0, 400)}`);
  return j;
}

export const num = (v) => Number(v ?? 0) || 0;
export const div = (a, b) => (b ? a / b : null);
export const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
