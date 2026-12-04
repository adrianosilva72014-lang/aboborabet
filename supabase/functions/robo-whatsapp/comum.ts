import { createClient } from "npm:@supabase/supabase-js@2";
import { chamarGroq } from "./groq.ts";

export const env = (k: string, d = "") => Deno.env.get(k) ?? d;
export const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
export const TZ = "America/Sao_Paulo";
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const iaGratis = () => !env("ANTHROPIC_API_KEY") && !!env("GROQ_API_KEY");
export const modeloIA = () => env("ANTHROPIC_API_KEY") ? env("CLAUDE_MODEL", "claude-haiku-5-5") : env("GROQ_API_KEY") ? `groq:${env("GROQ_MODEL", "openai/gpt-oss-120b")}` : "nenhuma";

export async function logErro(origem: string, mensagem: unknown, detalhe?: unknown) {
  const msg = mensagem instanceof Error ? mensagem.message : String(mensagem);
  console.error("[erro]", origem, msg, detalhe ?? "");
  try {
    const d = detalhe instanceof Error ? { stack: detalhe.stack } : mensagem instanceof Error ? { stack: mensagem.stack, extra: detalhe ?? null } : detalhe ?? null;
    await db.from("erros").insert({ origem, mensagem: msg.slice(0, 1000), detalhe: d ? JSON.parse(JSON.stringify(d)) : null });
  } catch (_) { /* nunca derrubar o fluxo por causa do log */ }
}

export async function getConfig<T = unknown>(chave: string, padrao: T): Promise<T> {
  const { data } = await db.from("config").select("valor").eq("chave", chave).maybeSingle();
  return (data?.valor ?? padrao) as T;
}

export function agoraBR() {
  return new Date().toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "full", timeStyle: "short" });
}

// Janela de 24h do WhatsApp: fora dela só é possível enviar modelo (template) aprovado pela Meta
export function dentroJanela(contato: { ultima_entrada_em?: string | null }) {
  if (!contato.ultima_entrada_em) return false;
  return Date.now() - new Date(contato.ultima_entrada_em).getTime() < 23.5 * 3600 * 1000;
}

// Envio pelo Kapso (KAPSO_API_KEY, mesmo formato da Meta via proxy) ou direto pela API Cloud da Meta (WHATSAPP_TOKEN)
export const usaKapso = () => !!env("KAPSO_API_KEY");
export async function enviarWhats(para: string, texto: string): Promise<{ ok: boolean; id?: string; erro?: string }> {
  const token = env("WHATSAPP_TOKEN"), phoneId = String(await getConfig("whatsapp_phone_number_id", "") || env("WHATSAPP_PHONE_NUMBER_ID")), kapso = usaKapso();
  texto = texto.replace(/\*\*(.+?)\*\*/g, "*$1*").replace(/^#{1,6}\s+/gm, ""); // negrito do WhatsApp é *texto*
  if ((!token && !kapso) || !phoneId) return { ok: false, erro: "WhatsApp não configurado (KAPSO_API_KEY ou WHATSAPP_TOKEN, e WHATSAPP_PHONE_NUMBER_ID)" };
  const url = kapso ? `${env("KAPSO_BASE_URL", "https://api.kapso.ai/meta/whatsapp")}/${env("KAPSO_GRAPH_VERSION", "v24.0")}/${phoneId}/messages`
    : `https://graph.facebook.com/${env("GRAPH_VERSION", "v23.0")}/${phoneId}/messages`;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: kapso ? { "X-API-Key": env("KAPSO_API_KEY"), "Content-Type": "application/json" } : { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto.slice(0, 4000), preview_url: true } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      await logErro("whatsapp_envio", `HTTP ${r.status}`, j);
      return { ok: false, erro: j?.error?.message ?? `HTTP ${r.status}` };
    }
    return { ok: true, id: j?.messages?.[0]?.id };
  } catch (e) {
    await logErro("whatsapp_envio", e);
    return { ok: false, erro: String(e) };
  }
}

// Economia: modelo mais barato por padrão (Haiku; troque com o secret CLAUDE_MODEL) e cache do prompt fixo
// e das ferramentas — o texto repetido em cada mensagem custa ~10% quando vem do cache.
export async function claude(params: { system: string; messages: unknown[]; tools?: any[]; max_tokens?: number; model?: string }) {
  const key = env("ANTHROPIC_API_KEY");
  if (!key && env("GROQ_API_KEY")) return await chamarGroq(params, env, sleep); // IA grátis (Groq) quando não há chave da Claude
  if (!key) throw new Error("Nenhuma IA configurada: cadastre GROQ_API_KEY (grátis) ou ANTHROPIC_API_KEY nos Secrets");
  const tools = params.tools?.length ? params.tools.map((t, i, a) => (i === a.length - 1 ? { ...t, cache_control: { type: "ephemeral" } } : t)) : undefined;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: params.model ?? env("CLAUDE_MODEL", "claude-haiku-5-5"),
      max_tokens: params.max_tokens ?? 1000,
      system: [{ type: "text", text: params.system, cache_control: { type: "ephemeral" } }],
      messages: params.messages,
      ...(tools ? { tools } : {}),
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Claude API ${r.status}: ${JSON.stringify(j).slice(0, 500)}`);
  return j;
}

export function textoDe(resp: { content: { type: string; text?: string }[] }) {
  return resp.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
}

export function extrairJSON(t: string) {
  try { return JSON.parse(t); } catch (_) { /* tenta achar o bloco */ }
  const m = t.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) throw new Error("resposta sem JSON");
  return JSON.parse(m[0]);
}

export const so_digitos = (s: string) => (s ?? "").replace(/\D/g, "");

export async function membroPorWhats(tel: string) {
  const t = so_digitos(tel);
  const { data } = await db.from("equipe").select("*").neq("papel", "pendente").not("whatsapp", "is", null);
  const m = (data ?? []).find((x) => so_digitos(x.whatsapp) === t);
  if (m) return m;
  const admins = env("ADMIN_NUMBERS").split(",").map(so_digitos).filter(Boolean);
  return admins.includes(t) ? { id: null, nome: "Administrador", papel: "admin", whatsapp: t } : null;
}

export async function numerosEquipe(): Promise<string[]> {
  const { data } = await db.from("equipe").select("whatsapp").in("papel", ["atendente", "gerente", "admin"]).not("whatsapp", "is", null);
  const lista = (data ?? []).map((x) => so_digitos(x.whatsapp));
  return [...new Set([...lista, ...env("ADMIN_NUMBERS").split(",").map(so_digitos)].filter(Boolean))];
}
