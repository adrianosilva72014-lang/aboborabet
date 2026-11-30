// Módulo compartilhado: Mercado Pago + Supabase (roda só no servidor)
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const MP_TOKEN = Deno.env.get("MP_ACCESS_TOKEN") ?? "";
export const MP_WEBHOOK_SECRET = Deno.env.get("MP_WEBHOOK_SECRET") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ALLOWED_ORIGIN = Deno.env.get("APP_ORIGIN") ?? "*";

export const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export function serviceClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const webhookUrl = () => `${SUPABASE_URL}/functions/v1/mp-webhook`;

export async function mp(path: string, init: RequestInit & { idempotencyKey?: string } = {}) {
  if (!MP_TOKEN) throw new HttpError(503, "PAYMENT_NOT_CONFIGURED", "Pagamento Pix ainda não configurado pelo administrador.");
  const headers: Record<string, string> = {
    Authorization: `Bearer ${MP_TOKEN}`,
    "Content-Type": "application/json",
  };
  if (init.idempotencyKey) headers["X-Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(`https://api.mercadopago.com${path}`, { ...init, headers });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    console.error("MP error", res.status, path, text.slice(0, 500));
    throw new HttpError(502, "GATEWAY_ERROR", data?.message ?? `Mercado Pago respondeu ${res.status}`);
  }
  return data;
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

/** Formato exigido pelo MP: yyyy-MM-ddTHH:mm:ss.SSS-03:00 */
export function mpDate(d: Date) {
  const local = new Date(d.getTime() - 3 * 3600_000);
  return local.toISOString().replace("Z", "-03:00");
}

/**
 * Fonte da verdade: consulta o pagamento no MP e aplica no banco.
 * Só confirma números quando o MP diz "approved" e o valor bate.
 */
export async function syncPayment(db: SupabaseClient, providerId: string): Promise<{ mpStatus: string; result: string; orderId: string | null }> {
  const p = await mp(`/v1/payments/${encodeURIComponent(providerId)}`);
  const orderId: string | null = p?.external_reference ?? null;
  const cents = Math.round(Number(p?.transaction_amount ?? 0) * 100);

  const { data: existing } = await db.from("payments").select("id").eq("provider_payment_id", String(p.id)).maybeSingle();
  const patch = {
    status: p.status,
    status_detail: p.status_detail,
    approved_at: p.date_approved,
    raw: p,
    updated_at: new Date().toISOString(),
  };
  if (existing) {
    await db.from("payments").update(patch).eq("id", existing.id);
  } else if (orderId) {
    const { data: o } = await db.from("orders").select("user_id").eq("id", orderId).maybeSingle();
    if (o) await db.from("payments").insert({ ...patch, order_id: orderId, user_id: o.user_id, provider_payment_id: String(p.id), amount_cents: cents });
  }

  if (p.status === "approved" && orderId) {
    const { data, error } = await db.rpc("confirm_payment", { p_order: orderId, p_provider_payment_id: String(p.id), p_amount_cents: cents });
    if (error) throw new HttpError(500, "CONFIRM_FAILED", error.message);
    return { mpStatus: p.status, result: data as string, orderId };
  }
  return { mpStatus: p.status, result: p.status, orderId };
}

export async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
